import { expect, test } from '@playwright/test'

async function mount(page) {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, sessionFlowStyle: 'flow',
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  await expect(page.locator('[data-prts-session-row]')).toBeVisible()
  await page.addStyleTag({ content: `
    [role=tree] { max-height: 150px; overflow-y: auto; }
    .rowActions, .sessionRow:hover .fixture_rowResting { display: none; }
    .sessionRow:hover .rowActions, .fixture_rowResting { display: inline-flex; }
  ` })
  const tree = page.getByRole('tree')
  await tree.evaluate(node => {
    node.insertAdjacentHTML('beforeend', Array.from({ length: 8 }, (_, i) => `
      <div class="sessionRow" role="treeitem" draggable="true" tabindex="0"
        aria-selected="false" data-row-key="session:${i}">
        <span class="title">Session ${i}</span>
        <span class="fixture_rowResting"><span class="fixture_timestamp">24天</span></span>
        <span class="rowActions"><span><button type="button">…</button></span></span>
      </div>`).join(''))
    // Observe the same bubbling boundaries as DSH's delegated previews.
    window.entries = []
    document.addEventListener('pointerover', event => {
      const row = event.target.closest('[data-prts-session-row]')
      if (row && !row.contains(event.relatedTarget)) window.entries.push(row.dataset.rowKey)
    })
  })
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  return { tree, root: page.locator('[data-prts-region="sessions"]'), current: page.locator('[data-prts-session-row]').first() }
}

test('scrolling suppresses passing rows and resumes only the stationary pointer’s final row', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  const next = tree.locator('[data-row-key="session:0"]')
  await current.hover()
  await page.clock.runFor(110)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  const step = (await next.boundingBox()).y - (await current.boundingBox()).y
  await page.mouse.wheel(0, step)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await expect.poll(() => next.evaluate(row => row.matches(':hover'))).toBe(true)
  await expect(current).not.toHaveAttribute('data-prts-pickup-ready')
  await page.clock.runFor(100)
  await expect(next.locator('[data-prts-session-actions]')).toHaveCSS('display', 'none')
  await expect(next.locator('[data-prts-session-resting]')).toBeVisible()
  await expect(next).toHaveCSS('--prts-row-shift', '0px')
  await expect(tree.locator('[data-prts-workspace-row]')).toHaveCSS('--prts-row-shift', '6px')
  await tree.evaluate((node, step) => { node.scrollTop += step }, step)
  const last = tree.locator('[data-row-key="session:1"]')
  await expect.poll(() => last.evaluate(row => row.matches(':hover'))).toBe(true)
  await page.clock.runFor(110)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await expect(tree.locator('[data-prts-pickup-ready]')).toHaveCount(0)
  expect(await page.evaluate(() => window.entries.slice(1))).toEqual([])
  await page.clock.runFor(60)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await expect(last).toHaveCSS('--prts-row-shift', '6px')
  await expect(last.locator('[data-prts-session-actions]')).toBeVisible()
  await expect(last).not.toHaveAttribute('data-prts-pickup-ready')
  await page.clock.runFor(100)
  await expect(last).toHaveAttribute('data-prts-pickup-ready', '')
  expect(await page.evaluate(() => window.entries.slice(1))).toEqual(['session:1'])
})

test('scrolling keeps real input targets and does not replay hover after pointer exit', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  await page.locator('[data-conversation-scroll]').dispatchEvent('scroll')
  await current.dispatchEvent('wheel', { deltaY: 20, ctrlKey: true })
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await tree.dispatchEvent('scroll', { bubbles: false })
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await current.evaluate(row => row.addEventListener('click', () => { row.dataset.clicked = '' }))
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(40)
  await expect(current).toHaveAttribute('data-clicked', '')
  await page.mouse.move(900, 600)
  await page.clock.runFor(300)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await expect(tree.locator('[data-prts-pickup-ready]')).toHaveCount(0)
  expect(await page.evaluate(() => window.entries.length)).toBe(1)
})

test('a short scroll preserves an open menu and restores the current row under a still mouse', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  await page.clock.runFor(110)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  const workspace = tree.locator('[data-prts-workspace-row]')
  await workspace.evaluate(row => row.classList.add('fixture_menuOpen'))
  await expect(workspace).toHaveAttribute('data-prts-row-menu-open', '')
  await tree.evaluate(node => { node.scrollTop = 2 })
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await expect(workspace.locator('[data-prts-workspace-actions]')).toBeVisible()
  await expect(current).toHaveAttribute('aria-selected', 'true')
  await expect(current).not.toHaveAttribute('data-prts-pickup-ready')
  await expect(current.locator('[data-prts-session-actions]')).toBeHidden()
  await page.clock.runFor(260)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  await expect(current.locator('[data-prts-session-actions]')).toBeVisible()
})

test('brief restarts adapt to the scroll rhythm and expire after a longer pause', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  const scroll = () => tree.dispatchEvent('scroll', { bubbles: false })
  const paused = () => root.evaluate(node => node.hasAttribute('data-prts-scrolling'))
  await scroll()
  await page.clock.runFor(150)
  expect(await paused()).toBe(false)
  // A 230ms gap would normally start a new hover on every step.
  await page.clock.runFor(80)
  for (const gap of [230, 230, 330, 390, 440]) {
    await scroll()
    await page.clock.runFor(gap)
    expect(await paused()).toBe(true)
  }
  await page.clock.runFor(10)
  expect(await paused()).toBe(false)
  expect(await page.evaluate(() => window.entries.length)).toBe(3)
  await page.clock.runFor(200)
  await scroll()
  await page.clock.runFor(150)
  expect(await paused()).toBe(false)
})

test('deliberate mouse movement ends the wait once and resets the next scroll', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  await tree.dispatchEvent('scroll')
  await page.clock.runFor(230)
  await tree.dispatchEvent('scroll')
  await page.clock.runFor(200)
  for (const movement of [{}, { buttons: 1, movementX: 5 }, { pointerType: 'touch', movementY: 5 }]) {
    await current.dispatchEvent('pointermove', { pointerType: 'mouse', ...movement })
  }
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  const box = await current.boundingBox()
  await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await expect(current.locator('[data-prts-session-actions]')).toBeVisible()
  await page.clock.runFor(50)
  await tree.dispatchEvent('scroll')
  await page.clock.runFor(120)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await page.clock.runFor(30)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await page.clock.runFor(110)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  expect(await page.evaluate(() => window.entries.length)).toBe(4)
})
