import sharp from 'sharp'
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

test('card and summary rings keep their composited masks across a selection change', async ({ page, context }) => {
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
    }).toContain('Trivial3DTransform')
  }
  await cdp.detach()

  const rings = await page.evaluateHandle(selectors => selectors.map(selector => document.querySelector(selector)), selectors)
  await page.locator(card).evaluate(row => {
    row.setAttribute('aria-selected', 'false')
    row.insertAdjacentHTML('afterend', '<div role="treeitem" aria-selected="true" data-row-key="session:other"><span class="title">Other session</span></div>')
  })
  await expect(page.locator('[data-row-key="session:other"]')).toHaveAttribute('data-prts-session-row', '')
  expect(await page.evaluate(({ selectors, rings }) => selectors.every((selector, index) =>
    document.querySelector(selector) === rings[index] && rings[index].getAnimations().length === 0
  ), { selectors, rings })).toBe(true)
})

test('summary list rings only animate while visible and keep turning during a sidebar scroll', async ({ page }) => {
  const summary = page.locator(trigger)
  const item = page.locator('[data-prts-session-summary-popover="ongoing"] [data-prts-running-orbit]').first()
  await expect(item).toHaveCSS('display', 'none')
  await summary.hover()
  await expect(item).toBeVisible()
  await expect(item).toHaveCSS('mask-image', /data:image\/webp/)
  await page.getByRole('tree').dispatchEvent('scroll', { bubbles: false })
  await expect(item).toBeVisible()
  await page.mouse.move(900, 600)
  await expect(item).toHaveCSS('display', 'none')
  await expect(summary.locator('[data-prts-running-orbit]')).toHaveCSS('mask-image', /data:image\/webp/)
})

test('under CPU throttling the ring pixels change while the A stays fixed', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page)
  const orbit = page.locator(trigger + ' [data-prts-running-orbit]')
  await expect(orbit).toBeVisible()
  const { x, y, width, height } = await orbit.boundingBox()
  const clip = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
  const sample = async () => {
    const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const ring = [], center = []
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const radius = Math.hypot(x + .5 - info.width / 2, y + .5 - info.height / 2) / info.width
      const i = (y * info.width + x) * info.channels
      if (radius < .2) center.push(...data.subarray(i, i + 3))
      if (radius > .35 && radius < .48) ring.push(...data.subarray(i, i + 3))
    }
    return { ring, center }
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  try {
    const first = await sample()
    await expect.poll(async () => {
      const next = await sample()
      expect(next.center).toEqual(first.center)
      return next.ring.filter((value, i) => Math.abs(value - first.ring[i]) > 20).length
    }).toBeGreaterThan(10)
  } finally {
    await cdp.detach()
  }
})

test('running room marker renders inside the native SVG and restores it when the state changes', async ({ page }) => {
  const icon = page.locator(card + ' svg[data-state]').first()
  const marker = icon.locator('[data-prts-running-marker]')
  const orbit = marker.locator('[data-prts-running-orbit]')
  await expect(marker.locator('text')).toHaveText('A')
  await expect(orbit).toHaveCSS('mask-image', /data:image\/webp/)
  await expect(icon.locator(':scope > g:not([data-prts-running-marker])')).toBeHidden()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(orbit).toHaveCSS('mask-image', /data:image\/webp/)
  await expect(orbit).toBeVisible()
  await expect(page.locator(trigger + ' [data-prts-running-orbit]')).toHaveCSS('mask-image', /data:image\/webp/)
  await icon.evaluate(el => el.setAttribute('data-state', 'warning'))
  await expect(marker).toHaveCount(0)
  await expect(icon.locator(':scope > g')).toBeVisible()
  await icon.evaluate(el => el.setAttribute('data-state', 'ongoing'))
  await expect(marker).toHaveCount(1)
})

test('running room marker replaces the RC span spinner without changing its layout slot', async ({ page }) => {
  const spinner = await mountSpanSpinner(page)
  await expect(spinner.locator('[data-prts-running-orbit]')).toHaveCSS('mask-image', /data:image\/webp/)
  await expect(spinner.locator('[data-native-rotor]')).toHaveCSS('display', 'none')
  await expect(spinner).toHaveCSS('width', '14px')
  await expect(spinner.locator(':scope > svg')).toHaveCSS('width', '20px')
  await spinner.evaluate(el => el.setAttribute('data-state', 'idle'))
  await expect(spinner.locator('svg')).toHaveCount(0)
  await expect(spinner.locator('[data-native-rotor]')).not.toHaveCSS('display', 'none')
})
