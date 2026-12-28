import { test, expect } from '@playwright/test'

async function open(page, style, mode) {
  await page.clock.install()
  await page.addInitScript(([sessionFlowStyle, sessionPlayback]) => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ revision: 1, value: {
      enabled: true, bootAnimation: false, motion: 'full', sessionFlowStyle, sessionPlayback, sessionFlowSpeed: 1.5,
    } }))
  }, [style, mode])
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  const row = page.locator('[data-prts-session-row][aria-selected="true"]')
  await expect(row).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow-style', style)
  await page.clock.pauseAt(new Date(Date.now() + 2500))
  await page.mouse.move(920, 600)
  return row
}

for (const style of ['electric', 'resonance']) {
  test(style + ' eases into a stationary baseline and wakes the existing animation', async ({ page }) => {
    const row = await open(page, style)
    const electric = style === 'electric'
    const target = row.locator(electric ? '[data-prts-electricity-strand="0"]' : '[data-prts-sand-frames]')
    const line = row.locator('[data-prts-session-electricity] line')
    const animation = await target.evaluateHandle(node => node.getAnimations()[0])
    const state = () => animation.evaluate(a => a.playState)
    const layer = electric ? target : target.locator('..')
    const scale = () => layer.evaluate(node => node.style.scale ? Number(node.style.scale.split(' ')[1]) : 1)
    await page.clock.fastForward(14000)
    await page.mouse.move(925, 600)
    await page.clock.fastForward(14900)
    expect(await scale()).toBe(1)
    await page.clock.runFor(900)
    expect(await scale()).toBeGreaterThan(.4)
    expect(await scale()).toBeLessThan(.6)
    if (electric) {
      const opacity = await line.evaluate(node => Number(getComputedStyle(node).opacity))
      expect(opacity).toBeCloseTo(.5, 1)
      const strokes = await row.locator('[data-prts-electricity-strand]').evaluateAll(paths =>
        paths.map(path => Number(getComputedStyle(path).strokeOpacity)))
      for (const stroke of strokes) {
        expect(stroke).toBeGreaterThan(.5)
        expect(stroke).toBeLessThan(1)
      }
    } else {
      await expect(layer).toHaveCSS('overflow', 'clip')
      const bounds = await layer.evaluate(node => {
        const tile = node.getBoundingClientRect()
        const group = node.parentElement.getBoundingClientRect()
        return [tile.bottom - group.bottom, tile.height / group.height]
      })
      expect(bounds[0]).toBeCloseTo(0, 1)
      expect(bounds[1]).toBeCloseTo(.5, 1)
    }
    await page.keyboard.press('Shift')
    await page.clock.runFor(400)
    expect(await scale()).toBe(1)
    if (electric) {
      await expect(line).toHaveCSS('opacity', '0')
      await expect(target).toHaveCSS('stroke-opacity', '1')
    }
    await page.clock.fastForward(15000)
    await page.clock.runFor(1500)
    if (electric) {
      // The last animation frame must not take a fully lit stroke with it.
      expect(await target.evaluate(node => Number(getComputedStyle(node).strokeOpacity))).toBeLessThan(.05)
      expect(await line.evaluate(node => Number(getComputedStyle(node).opacity))).toBeGreaterThan(.95)
    }
    await page.clock.runFor(200)
    expect(await state()).toBe('paused')
    expect(await scale()).toBe(0)
    if (electric) {
      const segment = await line.evaluate(node => {
        const y = x => new DOMPoint(x, 0).matrixTransform(node.getScreenCTM()).y
        return [node.getBoundingClientRect().width, node.getBBox().height, y(0), y(node.x2.baseVal.value)]
      })
      expect(segment[0]).toBeGreaterThan(80)
      expect(segment[1]).toBe(0)
      expect(segment[2]).toBe(segment[3])
      await expect(line).toHaveCSS('opacity', '1')
      for (const property of ['stroke', 'stroke-width', 'filter', 'vector-effect']) {
        const expected = await target.evaluate((node, prop) => getComputedStyle(node).getPropertyValue(prop), property)
        await expect(line).toHaveCSS(property, expected)
      }
      expect(await row.locator('[data-prts-electricity-strand]').evaluateAll(paths =>
        paths.every(path => path.getBoundingClientRect().height === 0))).toBe(true)
    } else {
      await expect(target).toBeHidden()
      await expect(row.locator('[data-prts-grain-bed]')).toBeVisible()
    }
    await row.evaluate(node => node.setAttribute('aria-label', 'Background update'))
    await row.dispatchEvent('pointermove', { pointerType: 'mouse', movementX: 0, movementY: 0 })
    await page.clock.runFor(500)
    expect(await state()).toBe('paused')
    await page.mouse.move(936, 600)
    await page.clock.runFor(160)
    expect(await scale()).toBeGreaterThan(.3)
    expect(await scale()).toBeLessThan(.7)
    await page.clock.runFor(300)
    expect(await scale()).toBe(1)
    expect(await state()).toBe('running')
    expect(await target.evaluate((node, a) => node.getAnimations()[0] === a, animation)).toBe(true)
    await expect.poll(() => animation.evaluate(a => a.playbackRate)).toBe(1.5)
  })
}

test('flow caps idle geometry updates and stops updating outside the viewport', async ({ page }) => {
  const row = await open(page, 'flow')
  const path = row.locator('[data-prts-session-lifeline-layer="body"]').first()
  const take = await path.evaluateHandle(node => {
    const obs = new MutationObserver(records => { writes += records.length })
    let writes = 0
    obs.observe(node, { attributes: true, attributeFilter: ['d'] })
    return () => { const n = writes; writes = 0; return n }
  })
  const writes = () => take.evaluate(read => read())
  await page.clock.fastForward(15100)
  await page.clock.runFor(100)
  await writes()
  await page.clock.runFor(1000)
  expect(await writes()).toBe(12)
  await page.keyboard.press('Shift')
  await page.clock.runFor(1000)
  expect(await writes()).toBeGreaterThan(45)
  await row.evaluate(node => { node.style.transform = 'translateY(5000px)' })
  await expect(row).not.toBeInViewport()
  await page.waitForTimeout(100)
  await writes()
  await page.clock.runFor(1000)
  expect(await writes()).toBe(0)
  await row.evaluate(node => { node.style.removeProperty('transform') })
  await expect(row).toBeInViewport()
  await page.waitForTimeout(100)
  await page.clock.runFor(250)
  expect(await writes()).toBeGreaterThan(5)
})


for (const style of ['electric', 'resonance']) {
  test(style + ' stays settled from first paint in eco mode and resumes when continuous playback is selected', async ({ page }) => {
    const row = await open(page, style, 'eco')
    const target = row.locator(style === 'electric' ? '[data-prts-electricity-strand="0"]' : '[data-prts-sand-frames]')
    const states = () => target.evaluate(node => node.getAnimations().map(a => a.playState))
    expect(await states()).toEqual([])
    await page.mouse.move(945, 610)
    await page.keyboard.press('Shift')
    await page.clock.runFor(600)
    expect(await states()).toEqual([])
    if (style === 'electric') await expect(row.locator('[data-prts-session-electricity] line')).toHaveCSS('opacity', '1')
    else await expect(target).toBeHidden()
    const switchMode = async mode => page.evaluate(value => { document.documentElement.dataset.prtsSessionPlayback = value }, mode)
    await switchMode('full')
    await page.clock.runFor(500)
    await page.clock.fastForward(20000)
    await page.clock.runFor(1800)
    expect(await states()).toEqual(['running'])
    await switchMode('auto')
    await page.clock.fastForward(15000)
    await page.clock.runFor(1800)
    expect(await states()).toEqual(['paused'])
    await switchMode('eco')
    await page.mouse.move(949, 616)
    await page.clock.runFor(500)
    expect(await states()).toEqual(['paused'])
  })
}
