import {test,expect} from '@playwright/test'
test('pickup starts only after 100ms of continuous hover',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('dsh.ui.prts.v1',JSON.stringify({version:12,enabled:true,bootAnimation:false,sessionFlowStyle:'flow'})))
 await page.goto('/tests/fixtures/rc2-harness.html')
 const row=page.locator('[data-prts-session-row]').first()
 await expect(row).toBeVisible()
 await page.clock.install()
 await page.clock.pauseAt(new Date(Date.now()+1000))
 await row.hover()
 const bar=row.locator('[data-prts-session-pickup-bar]').first()
 await expect(bar).toHaveCSS('visibility','hidden')
 await expect(bar).toHaveCSS('animation-name','none')
 await page.clock.runFor(80)
 await expect(row).not.toHaveAttribute('data-prts-pickup-ready','')
 await expect(row.locator('[data-prts-session-pickup-baseline]')).toHaveCSS('visibility','visible')
 await page.mouse.move(1200,20)
 await page.clock.runFor(150)
 await expect(row).not.toHaveAttribute('data-prts-pickup-ready','')
 await row.hover()
 await page.clock.runFor(110)
 await expect(bar).toHaveCSS('visibility','visible')
 await expect(bar).toHaveCSS('animation-name','prts-session-pickup-sample')
 await page.mouse.move(1200,20)
 await expect(bar).toHaveCSS('animation-name','none')
})

test('idle pickup settles to its baseline and real movement restores the same animation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, sessionFlowStyle: 'flow',
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const row = page.locator('[data-prts-session-row]').first()
  await expect(row).toBeVisible()
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await row.hover()
  const bar = row.locator('[data-prts-session-pickup-bar]').first()
  const indicator = row.locator('[data-prts-session-pickup-indicator]')
  await page.clock.runFor(110)
  await expect(bar).toHaveCSS('animation-name', 'prts-session-pickup-sample')
  await page.clock.runFor(2000)
  const box = await row.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x + 3, y)
  await page.clock.runFor(1500)
  await expect(bar).toHaveCSS('animation-play-state', 'running')
  const wave = await bar.evaluateHandle(node => node.getAnimations().find(a => a instanceof CSSAnimation))
  // Sample the actual transitions at their midpoint, independent of frame rate.
  const settling = await row.evaluateHandle(node => {
    let sample
    const observer = new MutationObserver(() => {
      if (node.dataset.prtsPickupReady !== 'paused') return
      observer.disconnect()
      const pickup = node.querySelector('[data-prts-session-pickup]')
      const transitions = pickup.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition)
      const bar = pickup.querySelector('[data-prts-session-pickup-bar]')
      const indicator = pickup.querySelector('[data-prts-session-pickup-indicator]')
      const full = bar.getBoundingClientRect().height
      for (const a of transitions) {
        a.pause()
        a.currentTime = a.effect.getTiming().duration / 2
      }
      const height = bar.getBoundingClientRect().height
      const opacity = Number(getComputedStyle(indicator).fillOpacity)
      for (const a of transitions) a.finish()
      sample = { full, height, opacity }
    })
    observer.observe(node, { attributes: true, attributeFilter: ['data-prts-pickup-ready'] })
    return () => sample
  })
  await page.clock.runFor(1550)
  const { full, height, opacity } = await settling.evaluate(read => read())
  expect(height).toBeGreaterThan(0)
  expect(height).toBeLessThan(full)
  expect(opacity).toBeGreaterThan(0)
  expect(opacity).toBeLessThan(1)
  await expect(bar).toHaveCSS('animation-play-state', 'paused')
  await expect(indicator).toHaveCSS('animation-play-state', 'paused')
  await expect(row.locator('[data-prts-session-pickup-baseline]')).toHaveCSS('visibility', 'visible')
  await expect(indicator).toHaveCSS('fill-opacity', '0')
  expect(await row.locator('[data-prts-session-pickup-bar]').evaluateAll(bars =>
    bars.every(bar => bar.getBoundingClientRect().height === 0))).toBe(true)
  await expect(row).toHaveAttribute('data-prts-row-hover', '')
  expect(await row.locator('[data-prts-session-pickup]').evaluate(node =>
    node.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0)
  await row.dispatchEvent('pointermove', { pointerType: 'mouse', movementX: 0, movementY: 0 })
  await expect(bar).toHaveCSS('animation-play-state', 'paused')
  await page.mouse.move(x + 6, y)
  await expect(bar).toHaveCSS('animation-play-state', 'running')
  await expect(indicator).toHaveCSS('animation-play-state', 'running')
  await expect(indicator).toHaveCSS('fill-opacity', '1')
  await expect(bar).toHaveCSS('scale', 'none')
  expect(await bar.evaluate((node, animation) => node.getAnimations().includes(animation), wave)).toBe(true)
  await page.mouse.move(1200, 20)
  await page.clock.runFor(3100)
  await expect(row).not.toHaveAttribute('data-prts-pickup-ready')
  await expect(bar).toHaveCSS('animation-name', 'none')
})
