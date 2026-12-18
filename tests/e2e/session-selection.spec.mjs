import { expect, test } from '@playwright/test'

async function mount(page) {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({ version: 12, enabled: true, bootAnimation: false })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const current = page.locator('[data-session-id="fixture-session"]')
  await current.evaluate(row => row.insertAdjacentHTML('afterend', `
    <div class="sessionRow" role="treeitem" aria-selected="false" data-row-key="session:target" tabindex="0">
      <span class="title">Another conversation</span>
      <span class="rowActions" style="padding-left:12px"><span><button type="button">…</button></span></span>
    </div>`))
  const target = page.locator('[data-row-key="session:target"]')
  await expect(target).toHaveAttribute('data-prts-session-row', '')
  return { current, target }
}

async function expectNativeSelection(page) {
  // Allow a queued sidebar scan to run, but never wait for the navigation timeout.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  expect(await page.locator('[data-prts-selection-target]').count()).toBe(0)
  await expect(page.locator('[aria-selected="true"] [data-prts-session-resonance]')).toHaveCount(1)
}

test('cancelling a press restores the current session without changing the host selection', async ({ page }) => {
  const { current, target } = await mount(page)
  await target.evaluate(row => row.addEventListener('click', () => { row.dataset.opened = '' }))
  const releaseOutside = async () => {
    await page.mouse.move(900, 700)
    await page.mouse.up()
  }
  for (const reason of ['dragstart', 'pointercancel', 'blur', 'release outside']) {
    await test.step(reason, async () => {
      await target.hover()
      await page.mouse.down()
      await expect(target.locator('[data-prts-session-resonance]')).toHaveCount(1)
      await expect(current).toHaveAttribute('aria-selected', 'true')
      await expect(target).toHaveAttribute('aria-selected', 'false')
      if (reason === 'release outside') await releaseOutside()
      else if (reason === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      else if (reason === 'dragstart') await target.dispatchEvent('dragstart')
      else await target.dispatchEvent('pointercancel', { pointerType: 'mouse', pointerId: 1 })
      await expectNativeSelection(page)
      if (reason !== 'release outside') await releaseOutside()
      await expect(target).not.toHaveAttribute('data-opened')
    })
  }
})

test('menu, action strip, modified presses and archived rows do not preview selection', async ({ page }) => {
  const { target } = await mount(page)
  await target.hover()
  for (const kind of ['menu', 'action strip', 'right button', 'Control', 'archived']) {
    await test.step(kind, async () => {
      if (kind === 'archived') await target.evaluate(row => row.setAttribute('aria-description', 'Archived'))
      if (kind === 'menu') await target.locator('button').hover()
      else if (kind === 'action strip') await target.locator('[data-prts-session-actions]').hover({ position: { x: 4, y: 12 } })
      else await target.hover()
      if (kind === 'Control') await page.keyboard.down('Control')
      const button = kind === 'right button' ? 'right' : 'left'
      await page.mouse.down({ button })
      await expectNativeSelection(page)
      await page.mouse.up({ button })
      if (kind === 'Control') await page.keyboard.up('Control')
      await expectNativeSelection(page)
    })
  }
})

test('a touch scroll never previews or opens a session', async ({ page }) => {
  const { target } = await mount(page)
  await target.evaluate(row => row.addEventListener('click', () => { row.dataset.opened = '' }))
  const cdp = await page.context().newCDPSession(page)
  const box = await target.boundingBox()
  const x = box.x + 48, y = box.y + 15
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await expect(target).toHaveAttribute('data-prts-session-touch', '')
  await expectNativeSelection(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 50 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expectNativeSelection(page)
  await expect(target).not.toHaveAttribute('data-opened')
})

async function freezeNavigation(page) {
  const { current, target } = await mount(page)
  await target.evaluate(row => {
    window.opens = []
    window.selectionFrames = []
    row.addEventListener('pointerdown', () => requestAnimationFrame(() => {
      const spine = row.querySelector('[data-prts-facility-spine]')
      const grains = row.querySelector('[data-prts-sand-frames]')
      window.selectionFrames.push({
        yellow: getComputedStyle(spine).getPropertyValue('--prts-facility-surface').trim(),
        active: !grains?.hidden && grains?.getAnimations().some(animation => animation.playState === 'running'),
        native: row.ariaSelected,
      })
    }))
    row.addEventListener('click', event => {
      window.opens.push({ frames: window.selectionFrames.length, trusted: event.isTrusted })
    })
  })
  await target.hover()
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  return { current, target }
}

for (const quick of [false, true]) {
  test(`session selection paints before the host handles a ${quick ? 'same-frame' : 'normal'} click`, async ({ page }) => {
    const { current, target } = await freezeNavigation(page)
    await page.mouse.down()
    if (!quick) await page.clock.runFor(48)
    await page.mouse.up()
    await page.clock.runFor(64)
    const { opens, frames } = await page.evaluate(() => ({ opens: window.opens, frames: window.selectionFrames }))
    expect(frames).toEqual([{ yellow: '#ffcc00', active: true, native: 'false' }])
    expect(opens).toHaveLength(1)
    expect(opens[0].frames).toBe(1)
    if (!quick) expect(opens[0].trusted).toBe(true)
    await expect(current.locator('[data-prts-session-resonance]')).toHaveCount(0)
    await current.evaluate(row => { row.ariaSelected = 'false' })
    await target.evaluate(row => { row.ariaSelected = 'true' })
    await page.clock.runFor(48)
    await expect(page.locator('[data-prts-selection-target]')).toHaveCount(0)
    await expect(target.locator('[data-prts-session-resonance]')).toHaveCount(1)
  })
}

test('a subsequent selection or a recycled row invalidates a pending click', async ({ page }) => {
  const { current, target } = await freezeNavigation(page)
  await page.mouse.down()
  await page.mouse.up()
  await current.click()
  await page.clock.runFor(64)
  expect(await page.evaluate(() => window.opens)).toEqual([])
  await target.click()
  await target.evaluate(row => { row.dataset.rowKey = 'session:different' })
  await page.clock.runFor(64)
  expect(await page.evaluate(() => window.opens)).toEqual([])
  await expect(page.locator('[data-prts-selection-target]')).toHaveCount(0)
  await expect(current.locator('[data-prts-session-resonance]')).toHaveCount(1)
})

test('a click that the host declines restores native selection without retrying', async ({ page }) => {
  const { current } = await freezeNavigation(page)
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(1100)
  expect(await page.evaluate(() => window.opens)).toHaveLength(1)
  await expect(page.locator('[data-prts-selection-target]')).toHaveCount(0)
  await expect(current.locator('[data-prts-session-resonance]')).toHaveCount(1)
})

test('a new host selection wins over an earlier press before its click can run', async ({ page }) => {
  const { current } = await freezeNavigation(page)
  await page.mouse.down()
  await page.mouse.up()
  await current.evaluate(row => {
    row.ariaSelected = 'false'
    row.insertAdjacentHTML('afterend', '<div role="treeitem" aria-selected="false" data-row-key="session:other"><span>Other</span></div>')
  })
  const other = page.locator('[data-row-key="session:other"]')
  await other.evaluate(row => { row.ariaSelected = 'true' })
  await page.clock.runFor(64)
  expect(await page.evaluate(() => window.opens)).toEqual([])
  await expect(page.locator('[data-prts-selection-target]')).toHaveCount(0)
  await expect(other.locator('[data-prts-session-resonance]')).toHaveCount(1)
})

test('a fast double click on a different title still reaches native rename', async ({ page }) => {
  const { target } = await freezeNavigation(page)
  const title = target.locator('[data-prts-row-title]')
  await title.evaluate(node => {
    let armed = false
    node.addEventListener('mousedown', event => { if (event.detail === 1) armed = true })
    node.addEventListener('dblclick', () => { if (armed) node.dataset.renaming = '' })
  })
  await title.dblclick()
  await page.clock.runFor(64)
  await expect(title).toHaveAttribute('data-renaming', '')
  expect(await page.evaluate(() => window.opens)).toHaveLength(1)
})
