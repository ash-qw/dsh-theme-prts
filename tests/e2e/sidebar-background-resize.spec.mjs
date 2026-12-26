import { expect, test } from '@playwright/test'

for (const protectedRegion of [false, true]) {
  test(`sidebar wallpaper covers every resized frame, protected=${protectedRegion}`, async ({ page }) => {
    await page.route('**/sidebar-resize-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
      <html data-dsh-prts data-prts-background-mode="split" data-prts-background-sidebar><head><style>
      html { --prts-nav-width:0px; --prts-sidebar-image-ratio:.46; --prts-host-top-inset:0px; }
      body { margin:0; } [data-prts-region="frame"] { display:flex; height:100vh; }
      [data-prts-region="sessions"] { width:56px; flex:none; }
      [data-prts-region="operation"] { flex:1; }
      </style><link rel="stylesheet" href="/src/styles/custom-background.css"></head><body>
      <nav data-prts-nav-rail></nav><div data-prts-region="frame"><div data-prts-region="sessions"></div><div data-prts-region="operation"></div></div>
      </body></html>` }))
    await page.goto('/sidebar-resize-fixture')
    const result = await page.evaluate(async protectedRegion => {
      const { createBackgroundLayout } = await import('/src/client/background-layout.js')
      const { createHostGeometryAdapter } = await import('/src/client/host-geometry-adapter.js')
      const sidebar = document.querySelector('[data-prts-region="sessions"]')
      const root = document.documentElement
      root.style.setProperty('--prts-host-top-inset', '12px', 'important')
      sidebar.style.setProperty('--prts-sidebar-width', '9px', 'important')
      const geometry = createHostGeometryAdapter({ window, document })
      geometry.start(document.querySelector('[data-prts-region="frame"]'))
      const measuredInset = root.style.getPropertyValue('--prts-host-top-inset')
      const background = createBackgroundLayout({ window, document })
      background.update({ sidebar: { width: 460, height: 1000, region: protectedRegion ? { x:.5, y:0, width:.4, height:1 } : null } })
      background.setEnabled(true)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const violations = [], widths = [280,56,320,180,400,56,280]
      let samples = 0
      // Registered after both adapters: checks the geometry in the resize
      // delivery before paint, not after a later rAF has hidden a stale frame.
      await new Promise(resolve => {
        const observer = new ResizeObserver(() => {
          const width = sidebar.clientWidth
          const declared = parseFloat(sidebar.style.getPropertyValue('--prts-sidebar-width'))
          const imageWidth = parseFloat(sidebar.style.getPropertyValue('--prts-protected-sidebar-width')) || Math.max(declared, innerHeight * .46)
          const x = parseFloat(sidebar.style.getPropertyValue('--prts-protected-sidebar-x')) || (declared-imageWidth)/2
          if (declared !== width || x > .01 || x + imageWidth < width - .01) violations.push({width,declared,imageWidth,x})
          samples++
          if (!widths.length) { observer.disconnect(); resolve(); return }
          requestAnimationFrame(() => { sidebar.style.width = `${widths.shift()}px` })
        })
        observer.observe(sidebar)
      })
      const rail=document.querySelector('[data-prts-nav-rail]')
      if(rail.style.getPropertyValue('--prts-sidebar-width')!==sidebar.style.getPropertyValue('--prts-sidebar-width')) violations.push('rail width mismatch')
      if(root.style.getPropertyValue('--prts-sidebar-width') || root.style.getPropertyValue('--prts-protected-sidebar-x')) violations.push('global wallpaper geometry')
      if(protectedRegion && rail.style.getPropertyValue('--prts-protected-sidebar-x')!==sidebar.style.getPropertyValue('--prts-protected-sidebar-x')) violations.push('rail position mismatch')
      background.dispose(); geometry.dispose()
      if(rail.style.getPropertyValue('--prts-sidebar-width') || sidebar.style.getPropertyValue('--prts-protected-sidebar-x')) violations.push('cleanup failed')
      const restored = (node, key) => [node.style.getPropertyValue(key), node.style.getPropertyPriority(key)]
      return {
        violations, samples, measuredInset,
        previousInset: restored(root, '--prts-host-top-inset'),
        previousWidth: restored(sidebar, '--prts-sidebar-width'),
      }
    }, protectedRegion)
    expect(result.samples).toBe(8)
    expect(result.violations).toEqual([])
    expect(result.measuredInset).toBe('0px')
    expect(result.previousInset).toEqual(['12px', 'important'])
    expect(result.previousWidth).toEqual(['9px', 'important'])
  })
}

test('switching sessions with different right docks keeps the sidebar wallpaper painted', async ({ page, context }) => {
  const id = '12345678-1234-1234-1234-123456789abc'
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ value: {
    enabled: true, bootAnimation: false, motion: 'reduced', cursor: 'system',
    backgroundMode: 'split', railDefaultHidden: true,
  } })))
  await page.route('**/prts-theme-api/backgrounds/configuration', route => route.fulfill({ json: {
    revision: 1, sidebar: { id, width: 500, height: 1000, region: { x: .2, y: .1, width: .6, height: .8 } },
  } }))
  await page.route('**/prts-theme-api/backgrounds/image/*', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="1000"><rect width="500" height="1000" fill="teal"/></svg>',
  }))
  const cdp = await context.newCDPSession(page)
  let layers = []
  cdp.on('LayerTree.layerTreeDidChange', event => { if (event.layers) layers = event.layers })
  await cdp.send('LayerTree.enable')
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  const sidebar = page.locator('[data-prts-region="sessions"]')
  await expect(sidebar).toHaveCSS('background-image', new RegExp(id))
  await sidebar.locator('[data-session-id="fixture-session"]').evaluate(row => row.insertAdjacentHTML('afterend',
    '<div role="treeitem" class="sessionRow" aria-selected="false" data-row-key="session:other"><span class="title">Other</span></div>'))
  await expect(sidebar.locator('[data-prts-session-row]')).toHaveCount(2)

  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-prts-region="sessions"]' })
  const { node } = await cdp.send('DOM.describeNode', { nodeId })
  const wallpaperLayer = () => layers.find(item => item.backendNodeId === node.backendNodeId && item.drawsContent)
  await expect.poll(() => wallpaperLayer()?.layerId).toBeTruthy()
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.evaluate(() => document.fonts.ready)
  await settle()
  const initial = wallpaperLayer()
  const paints = []
  cdp.on('LayerTree.layerPainted', ({ layerId, clip }) => {
    if (layerId === initial.layerId) paints.push(clip)
  })
  for (const open of [true, false, true, false]) {
    await sidebar.evaluate((sidebar, open) => {
      const frame = sidebar.closest('[data-prts-region="frame"]')
      frame.style.gridTemplateColumns = `280px minmax(0px,1fr) ${open ? 540 : 0}px`
      // Also force inherited style recalculation without changing the wallpaper geometry.
      frame.style.setProperty('--session-dock-width', open ? '540px' : '0px')
      sidebar.querySelectorAll('[data-prts-session-row]').forEach((row, index) => {
        row.setAttribute('aria-selected', String(index === Number(open)))
      })
    }, open)
    await settle()
    expect(wallpaperLayer()?.layerId).toBe(initial.layerId)
    expect(paints).toEqual([])
  }
  // A real change to the shade must still reach the same layer.
  await page.evaluate(() => document.documentElement.style.setProperty('--prts-background-shade', '75%'))
  await expect.poll(() => paints.length).toBeGreaterThan(0)
  await cdp.detach()
})
