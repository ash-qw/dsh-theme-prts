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
    .sessionRow:hover .title { text-overflow: clip; }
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

test('scrolling suppresses all passing rows until the mouse moves over the final row', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  const next = tree.locator('[data-row-key="session:0"]')
  const idle = tree.locator('[aria-selected="false"]')
  await expect(idle.locator('[data-prts-session-lifeline-layer], [data-prts-session-pickup-bar]')).toHaveCount(0)
  await current.hover()
  await page.clock.runFor(110)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  await expect(current).toHaveAttribute('data-prts-row-hover', '')
  const step = (await next.boundingBox()).y - (await current.boundingBox()).y
  await page.mouse.wheel(0, step)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await expect.poll(() => next.evaluate(row => row.matches(':hover'))).toBe(true)
  await expect(current).not.toHaveAttribute('data-prts-pickup-ready')
  await page.clock.runFor(100)
  await expect(next.locator('[data-prts-session-actions]')).toHaveCSS('display', 'none')
  await expect(next.locator('[data-prts-session-resting]')).toBeVisible()
  await expect(next.locator('[data-prts-row-title]')).toHaveCSS('text-overflow', 'ellipsis')
  await expect(next).toHaveCSS('--prts-row-shift', '0px')
  await expect(tree.locator('[data-prts-workspace-row]')).toHaveCSS('--prts-row-shift', '6px')
  await tree.evaluate((node, step) => { node.scrollTop += step }, step)
  const last = tree.locator('[data-row-key="session:1"]')
  await expect.poll(() => last.evaluate(row => row.matches(':hover'))).toBe(true)
  await page.clock.runFor(50)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await expect(tree.locator('[data-prts-pickup-ready], [data-prts-row-hover]')).toHaveCount(0)
  expect(await page.evaluate(() => window.entries.slice(1))).toEqual([])
  await page.clock.runFor(1000)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await expect(last).not.toHaveAttribute('data-prts-row-hover')
  await expect(last.locator('[data-prts-session-actions]')).toBeHidden()
  expect(await page.evaluate(() => window.entries.slice(1))).toEqual([])
  const box = await last.boundingBox()
  await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2)
  await expect(last).toHaveAttribute('data-prts-row-hover', '')
  await expect(last).toHaveCSS('--prts-row-shift', '6px')
  await expect(last.locator('[data-prts-session-actions]')).toBeVisible()
  await expect(last.locator('[data-prts-row-title]')).toHaveCSS('text-overflow', 'clip')
  await expect(last).not.toHaveAttribute('data-prts-pickup-ready')
  await expect(last.locator('[data-prts-session-pickup-baseline]')).toBeAttached()
  await expect(idle.locator('[data-prts-session-pickup-bar]')).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(last).toHaveAttribute('data-prts-pickup-ready', '')
  await expect(last.locator('[data-prts-session-pickup-bar]')).toHaveCount(11)
  await expect(last.locator('[data-prts-session-pickup-bar]').first()).toHaveCSS('animation-name', 'prts-session-pickup-sample')
  await expect(idle.locator('[data-prts-session-lifeline-layer]')).toHaveCount(0)
  expect(await page.evaluate(() => window.entries.slice(1))).toEqual(['session:1'])
})

test('scrolling leaves the row without telling DSH the mouse left its sidebar', async ({ page }) => {
  const { tree, current } = await mount(page)
  await tree.evaluate(node => {
    const list = document.createElement('div')
    list.setAttribute('data-sidebar-list-area', '')
    node.before(list)
    list.append(node)
    window.exits = []
    document.addEventListener('pointerout', event => {
      if (!node.contains(event.target)) return
      window.exits.push(list.contains(event.relatedTarget) ? 'inside' : 'outside')
    })
  })
  await current.hover()
  await tree.dispatchEvent('scroll')
  await page.clock.runFor(800)
  await expect(current).not.toHaveAttribute('data-prts-row-hover')
  expect(await page.evaluate(() => window.exits)).toEqual(['inside'])
  await page.mouse.move(900, 600)
  expect(await page.evaluate(() => window.exits)).toEqual(['inside', 'outside'])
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

test('a short scroll preserves an open menu and restores only the current row flow', async ({ page }) => {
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
  await page.clock.runFor(400)
  await expect(root).not.toHaveAttribute('data-prts-scrolling')
  await expect(current).not.toHaveAttribute('data-prts-row-hover')
  await expect(current.locator('[data-prts-session-actions]')).toBeHidden()
  const path = current.locator('[data-prts-session-lifeline-layer]').first()
  const before = await path.getAttribute('d')
  // The animator captured the browser's frame clock before the test paused timers.
  await expect.poll(() => path.getAttribute('d')).not.toBe(before)
  await expect(workspace.locator('[data-prts-workspace-actions]')).toBeVisible()
})

test('separate scroll bursts never replay hover, including after a row replacement', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  for (const gap of [230, 330, 500, 1200]) {
    await tree.dispatchEvent('scroll')
    await page.clock.runFor(gap)
    await expect(root).not.toHaveAttribute('data-prts-scrolling')
    await expect(current).not.toHaveAttribute('data-prts-row-hover')
  }
  await current.evaluate(row => row.replaceWith(row.cloneNode(true)))
  await page.clock.runFor(500)
  await expect(current).not.toHaveAttribute('data-prts-row-hover')
  expect(await page.evaluate(() => window.entries.length)).toBe(1)
  const box = await current.boundingBox()
  await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2)
  await expect(current).toHaveAttribute('data-prts-row-hover', '')
  expect(await page.evaluate(() => window.entries.length)).toBe(2)
})

test('only unpressed mouse movement after scrolling restores hover once', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  await current.hover()
  await tree.dispatchEvent('scroll')
  const box = await current.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x + 2, y)
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await page.clock.runFor(200)
  for (const movement of [{}, { buttons: 1, movementX: 5 }, { pointerType: 'touch', movementY: 5 }, { pointerType: 'pen', movementY: 5 }]) {
    await current.dispatchEvent('pointermove', { pointerType: 'mouse', ...movement })
  }
  await expect(current).not.toHaveAttribute('data-prts-row-hover')
  await page.mouse.move(x + 3, y)
  await page.mouse.move(x + 4, y)
  await expect(current.locator('[data-prts-session-actions]')).toBeVisible()
  await page.clock.runFor(110)
  await expect(current).toHaveAttribute('data-prts-pickup-ready', '')
  expect(await page.evaluate(() => window.entries.length)).toBe(2)
})

test('scrolling holds workspace slots while the card and summary rings keep turning', async ({ page }) => {
  const { tree, root, current } = await mount(page)
  const workspace = tree.locator('[data-prts-workspace-row]')
  const icon = workspace.locator('[data-prts-workspace-icon]')
  const disclosure = workspace.locator('[data-prts-workspace-disclosure]')
  const near = workspace.locator('[data-prts-silhouette-layer="near"]')
  const signals = [current, root.locator('[data-prts-session-summary-trigger="ongoing"]')]
    .map(node => node.locator('[data-prts-running-orbit]'))
  await page.addStyleTag({ content: `
    .projectRow [data-prts-workspace-disclosure], .projectRow:hover [data-prts-workspace-icon] { display:none; }
    .projectRow [data-prts-workspace-icon], .projectRow:hover [data-prts-workspace-disclosure] { display:inline-flex; }
  ` })
  await workspace.hover()
  await expect(disclosure).toBeVisible()
  await expect(near).toHaveCSS('animation-name', 'prts-silhouette-drift')
  for (const signal of signals) await expect(signal).toBeVisible()
  await tree.dispatchEvent('scroll', { bubbles: false })
  await expect(workspace).not.toHaveAttribute('data-prts-row-hover')
  await expect(icon).toBeVisible()
  await expect(disclosure).toBeHidden()
  await expect(near).toHaveCSS('animation-name', 'none')
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  for (const signal of signals) {
    await expect(signal).toBeVisible()
    await expect(signal).toHaveCSS('mask-image', /data:image\/webp/)
  }
  await expect(root).toHaveAttribute('data-prts-scrolling', '')
  await page.clock.runFor(600)
  await expect(workspace).not.toHaveAttribute('data-prts-row-hover')
  await expect(near).toHaveCSS('animation-name', 'none')
  const box = await workspace.boundingBox()
  await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2)
  await expect(workspace).toHaveAttribute('data-prts-row-hover', '')
  await expect(disclosure).toBeVisible()
  await expect(icon).toBeHidden()
  await expect(near).toHaveCSS('animation-name', 'prts-silhouette-drift')
  for (const signal of signals) await expect(signal).toBeVisible()
})

test('a stationary mouse does not block dragging or keyboard actions after scrolling', async ({ page }) => {
  const { tree } = await mount(page)
  const row = tree.locator('[data-row-key="session:0"]')
  await row.hover()
  await tree.dispatchEvent('scroll')
  await page.clock.runFor(500)
  await row.evaluate(node => node.addEventListener('dragstart', event => {
    node.dataset.dragged = ''
    event.preventDefault()
  }, { once: true }))
  const box = await row.boundingBox()
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 15, box.y + box.height / 2, { steps: 3 })
  await page.mouse.up()
  await expect(row).toHaveAttribute('data-dragged', '')
  await expect(row).not.toHaveAttribute('data-prts-row-hover')
  await row.evaluate(node => {
    const entry = document.createElement('button')
    entry.style.position = 'fixed'
    node.before(entry)
    entry.focus()
  })
  await page.keyboard.press('Tab')
  await expect(row).toBeFocused()
  await expect(row.locator('[data-prts-session-actions]')).toBeVisible()
  await expect(row).not.toHaveAttribute('data-prts-row-hover')
})
