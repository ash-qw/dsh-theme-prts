import { expect, test } from '@playwright/test'

const card = '[data-session-id="fixture-session"]'
const trigger = '[data-prts-session-summary-trigger="ongoing"]'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({ version: 12, enabled: true, bootAnimation: false })))
  await page.goto('/tests/fixtures/rc7-harness.html')
})

async function mountSpanSpinner(page) {
  const row = page.locator(card)
  await row.locator('svg[data-state="ongoing"]').evaluate(svg => {
    const slot = document.createElement('span')
    slot.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px'
    slot.innerHTML = `<span data-state="ongoing" aria-hidden="true" style="display:inline-block;flex:none;width:14px;height:14px">
      <span data-native-track></span><span data-native-rotor></span>
    </span><span style="position:absolute;clip-path:inset(50%)">运行中</span>`
    svg.replaceWith(slot)
  })
  return row.locator('span[data-state]')
}

test('card and summary rings keep their composited animations across a selection change', async ({ page, context }) => {
  await mountSpanSpinner(page)
  const selectors = [card, trigger].map(root => root + ' [data-prts-running-orbit]')
  const cdp = await context.newCDPSession(page)
  const { root } = await cdp.send('DOM.getDocument')
  let layers = []
  cdp.on('LayerTree.layerTreeDidChange', event => { if (event.layers) layers = event.layers })
  await cdp.send('LayerTree.enable')
  for (const selector of selectors) {
    await expect(page.locator(selector)).toBeVisible()
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    const { node } = await cdp.send('DOM.describeNode', { nodeId })
    await expect.poll(async () => {
      const layer = layers.find(layer => layer.backendNodeId === node.backendNodeId && layer.drawsContent)
      if (!layer) return []
      const reasons = await cdp.send('LayerTree.compositingReasons', { layerId: layer.layerId }).catch(() => null)
      return reasons?.compositingReasonIds ?? []
    }).toContain('ActiveTransformAnimation')
  }
  await cdp.detach()

  const animations = await page.evaluateHandle(selectors => selectors.map(selector => document.querySelector(selector).getAnimations()[0]), selectors)
  await page.locator(card).evaluate(row => {
    row.setAttribute('aria-selected', 'false')
    row.insertAdjacentHTML('afterend', '<div role="treeitem" aria-selected="true" data-row-key="session:other"><span class="title">Other session</span></div>')
  })
  await expect(page.locator('[data-row-key="session:other"]')).toHaveAttribute('data-prts-session-row', '')
  expect(await page.evaluate(({ selectors, animations }) => selectors.every((selector, index) =>
    document.querySelector(selector).getAnimations()[0] === animations[index] && animations[index].playState === 'running'
  ), { selectors, animations })).toBe(true)
})

test('only the segmented ring turns while the A stays fixed', async ({ page }) => {
  const marker = page.locator(trigger + ' [data-prts-running-marker]')
  const frames = await marker.evaluate(node => {
    const orbit = node.querySelector('[data-prts-running-orbit]')
    const letter = node.querySelector('text')
    const animation = orbit.getAnimations()[0]
    animation.pause()
    return [0, 300, 600, 2400].map(ms => {
      animation.currentTime = ms
      const matrix = new DOMMatrix(getComputedStyle(orbit).transform)
      return { angle: Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI), letter: letter.getBoundingClientRect().toJSON() }
    })
  })
  expect(frames.map(frame => frame.angle)).toEqual([0, 45, 90, 0])
  for (const frame of frames) expect(frame.letter).toEqual(frames[0].letter)
})

test('running room marker renders inside the native SVG and restores it when the state changes', async ({ page }) => {
  const icon = page.locator(card + ' svg[data-state]').first()
  const marker = icon.locator('[data-prts-running-marker]')
  const orbit = marker.locator('[data-prts-running-orbit]')
  await expect(marker.locator('text')).toHaveText('A')
  await expect(orbit).toHaveCSS('animation-name', 'prts-running-room-orbit')
  await expect(icon.locator(':scope > g:not([data-prts-running-marker])')).toBeHidden()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(orbit).toHaveCSS('animation-name', 'prts-running-room-orbit')
  await expect(orbit).toHaveCSS('animation-duration', '2.4s')
  await expect(page.locator(trigger + ' [data-prts-running-orbit]')).toHaveCSS('animation-name', 'prts-running-room-orbit')
  await icon.evaluate(el => el.setAttribute('data-state', 'warning'))
  await expect(marker).toHaveCount(0)
  await expect(icon.locator(':scope > g')).toBeVisible()
  await icon.evaluate(el => el.setAttribute('data-state', 'ongoing'))
  await expect(marker).toHaveCount(1)
})

test('running room marker replaces the RC span spinner without changing its layout slot', async ({ page }) => {
  const spinner = await mountSpanSpinner(page)
  await expect(spinner.locator('[data-prts-running-orbit]')).toHaveCSS('animation-name', 'prts-running-room-orbit')
  await expect(spinner.locator('[data-native-rotor]')).toHaveCSS('display', 'none')
  await expect(spinner).toHaveCSS('width', '14px')
  await expect(spinner.locator(':scope > svg')).toHaveCSS('width', '20px')
  await spinner.evaluate(el => el.setAttribute('data-state', 'idle'))
  await expect(spinner.locator('svg')).toHaveCount(0)
  await expect(spinner.locator('[data-native-rotor]')).not.toHaveCSS('display', 'none')
})
