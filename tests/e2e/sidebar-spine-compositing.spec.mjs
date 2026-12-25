import { expect, test } from '@playwright/test'

for (const fixture of ['rc2', 'rc7']) for (const scheme of ['dark', 'light']) for (const kind of ['workspace', 'session']) {
  test(`sidebar spine uses an accelerated transform (${fixture}, ${scheme}, ${kind})`, async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(scheme => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, scheme, motion: 'system', bootAnimation: false,
    })), scheme)
    await page.goto(`/tests/fixtures/${fixture}-harness.html`)
    await expect(page.locator('html')).toHaveAttribute('data-dsh-prts', '')
    const row = page.locator(`[data-prts-${kind}-row]`).first()
    if (kind === 'workspace') await row.evaluate(node => node.setAttribute('aria-expanded', 'false'))
    const spine = row.locator('> [data-prts-facility-spine]')
    await expect(spine).toHaveAttribute('data-prts-facility-vector', '')
    await page.mouse.move(1100, 800)
    await expect(spine).toHaveCSS('transform', 'matrix(0.25, 0, 0, 1, 0, 0)')
    await expect(spine).toHaveCSS('transition-duration', '0.22s')
    await page.addStyleTag({ content: 'html[data-dsh-prts] [data-prts-facility-spine] { transition-duration: 1200ms; }' })
    const session = await context.newCDPSession(page)
    await session.send('DOM.enable')
    const { root } = await session.send('DOM.getDocument')
    const { nodeId } = await session.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: `[data-prts-${kind}-row] > [data-prts-facility-spine]`,
    })
    const { node } = await session.send('DOM.describeNode', { nodeId })
    let layers = []
    session.on('LayerTree.layerTreeDidChange', event => { if (event.layers) layers = event.layers })
    await session.send('LayerTree.enable')
    await row.hover()
    await expect.poll(async () => {
      for (const layer of layers.filter(layer => layer.backendNodeId === node.backendNodeId)) {
        const reasons = await session.send('LayerTree.compositingReasons', { layerId: layer.layerId }).catch(() => ({ compositingReasons: [] }))
        if (reasons.compositingReasons.includes('Has an active accelerated transform animation or transition.')) return true
      }
      return false
    }, { timeout: 1500, intervals: [20, 40, 80, 100] }).toBe(true)
    await expect(spine).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
    const isolation = await row.evaluate(node => {
      const face = node.querySelector('[data-prts-facility-face]')
      return {
        row: getComputedStyle(node).getPropertyValue('--prts-row-shift').trim(),
        face: getComputedStyle(face).getPropertyValue('--prts-row-shift').trim(),
        graphic: getComputedStyle(face.querySelector('svg')).getPropertyValue('--prts-row-shift').trim(),
      }
    })
    expect(isolation).toEqual({ row: '6px', face: '6px', graphic: '0px' })
    await page.mouse.move(1100, 800)
    await expect(spine).toHaveCSS('transform', 'matrix(0.25, 0, 0, 1, 0, 0)')
    if (kind === 'workspace') {
      await row.evaluate(node => node.setAttribute('aria-expanded', 'true'))
      await expect(spine).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
      await expect(spine).toHaveCSS('transition-duration', '0s')
    }
  })
}

test('idle cards share the scrolling list layer while the running ring stays independent', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false,
  })))
  const cdp = await context.newCDPSession(page)
  let layers = []
  cdp.on('LayerTree.layerTreeDidChange', event => { if (event.layers) layers = event.layers })
  await cdp.send('LayerTree.enable')
  await page.goto('/tests/fixtures/rc7-harness.html')
  const tree = page.getByRole('tree')
  await expect(tree).toHaveCSS('will-change', 'auto')
  await tree.evaluate(node => {
    const viewport = document.createElement('div')
    viewport.setAttribute('data-sidebar-scrollport', '')
    const list = document.createElement('div')
    list.setAttribute('data-sidebar-list-area', '')
    list.style.cssText = 'height: 240px; overflow-y: auto'
    node.before(viewport)
    viewport.append(list)
    list.append(node)
    node.insertAdjacentHTML('beforeend', Array.from({ length: 20 }, (_, i) => `
      <div role="treeitem" aria-selected="false" data-row-key="session:${i}" class="sessionRow">
        <span class="title">Idle ${i}</span><span class="sessionTime">2h</span>
      </div>`).join(''))
  })
  const list = page.locator('[data-sidebar-list-area]')
  await expect(list).toHaveCSS('will-change', 'scroll-position')
  await expect(tree).toHaveCSS('will-change', 'transform')
  await expect(list.locator('[aria-selected="false"] [data-prts-session-pickup]')).toHaveCount(20)
  // The animated selection paints last within the tree, below the host's fade.
  await expect(list).toHaveCSS('isolation', 'isolate')
  await expect(tree.locator('[data-prts-session-row][aria-selected="true"]')).toHaveCSS('z-index', '1')
  await expect(tree.locator('[aria-selected="false"]').first()).toHaveCSS('z-index', 'auto')
  const { root } = await cdp.send('DOM.getDocument')
  for (const selector of ['[role="tree"]', '[role="tree"] [data-prts-running-orbit]']) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    const { node } = await cdp.send('DOM.describeNode', { nodeId })
    await expect.poll(() => layers.some(layer => layer.backendNodeId === node.backendNodeId && layer.drawsContent),
      { message: `Expected a separate content layer for ${selector}` }).toBe(true)
  }
  const before = layers
  await tree.evaluate(node => node.querySelectorAll('[aria-selected="false"]').forEach(row => row.remove()))
  await expect(list.locator('[data-prts-session-row]')).toHaveCount(1)
  await expect.poll(() => layers !== before).toBe(true)
  // The scrollbar and list can lose layers when the content fits. A layer
  // per idle row (or per title, face and pickup) would exceed this allowance.
  expect(before.length - layers.length).toBeLessThan(20)
  await cdp.detach()
})
