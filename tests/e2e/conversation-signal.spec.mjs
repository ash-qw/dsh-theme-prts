import { test, expect } from '@playwright/test'
import sharp from 'sharp'

async function mount(page, options = {}) {
  await page.addInitScript(options => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ value: {
      enabled: true, bootAnimation: false, cursor: 'system', ...options,
    } }))
  }, options)
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await expect(page.locator('html')).toHaveAttribute('data-dsh-prts')
}

for (const width of [390, 1440]) test('signal controls persist without preview or permission changes at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 })
  await mount(page)
  if (await page.locator('[data-prts-rail-launcher]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  await page.locator('[data-prts-rail-brand]').click()
  await page.locator('[data-prts-settings-jump="interaction"]').click()
  const panel = page.locator('[data-prts-signal-settings]')
  const button = name => panel.getByRole('button', { name, exact: true })
  await expect(button('仅完全权限')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('30 分钟')).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByText(/预览/)).toHaveCount(0)
  const slider = panel.getByRole('slider', { name: '彩蛋出现频率' })
  await expect(slider).toHaveValue('15')
  await button('关闭').click()
  await expect(slider).toBeHidden()
  await expect(button('30 分钟')).toBeHidden()
  await button('所有权限').click()
  await slider.scrollIntoViewIfNeeded()
  const bounds = await slider.boundingBox()
  await page.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.up()
  await expect(panel.locator('#prts-signal-note')).toContainText('30–90 秒')
  await slider.fill('62')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '63%')
  await expect(panel.locator('output')).toHaveText('63%')
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.signalFrequency)).toBe(63)
  await button('每次').click()
  await expect(slider).toHaveValue('100')
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('30 分钟')).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('#prts-signal-note')).toContainText('不限')
  await button('不限').click()
  await expect(button('不限')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.evaluate(() => {
    const { nativeConfigForm, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    const { signalMode, signalCooldown, signalFrequency } = nativeConfigForm.getSnapshot().value
    return [signalMode, signalCooldown, signalFrequency, sessionFaces.permissions.getSnapshot().currentValue]
  })).toEqual(['all', 0, 100, 'workspace-write'])
  await expect(panel.locator('#prts-signal-note')).toContainText('每轮开始')
  await panel.screenshot({ path: test.info().outputPath('signal-controls.png') })
  expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
})

test('every run with no interval fires on consecutive short runs without a forced draw', async ({ page }) => {
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  const layer = page.locator('[data-prts-conversation-signal]')
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await expect(layer).toHaveAttribute('data-prts-conversation-signal', 'gaze')
  const running = value => page.evaluate(running => {
    window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([['fixture-session', { running }]]))
  }, value)
  await running(false)
  expect(await layer.count()).toBe(1)
  await running(true)
  expect(await layer.count()).toBe(0)
  await expect(layer).toHaveAttribute('data-prts-conversation-signal', 'gaze')
  await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map()))
  expect(await layer.count()).toBe(1)
  await expect(layer).toHaveCount(0, { timeout: 12000 })
})

for (const style of ['native', 'deck-chat']) for (const width of [390, 1440]) test(`single eye in ${style} at ${width} overlays chat, passes input through and stops on approval`, async ({ page }, testInfo) => {
  const requests = []
  page.on('request', request => {
    if (request.url().includes('/backgrounds/signals/')) requests.push(new URL(request.url()).pathname)
  })
  await page.setViewportSize({ width, height: 900 })
  await page.clock.install()
  await mount(page, { conversationStyle: style, signalFrequency: 100, signalMode: style === 'native' ? 'full' : 'all' })
  const layer = page.locator('[data-prts-conversation-signal]')
  const emblem = page.locator('[data-prts-particle-layer]')
  const initialOpacity = await emblem.evaluate(node => getComputedStyle(node).opacity)
  expect(requests).toEqual([])
  await page.evaluate(style => {
    const main = document.querySelector('[data-slot="conversation"]')
    // The fixture reserves 280px for its mock sidebar even in a phone viewport.
    if (innerWidth < 720) {
      const frame = document.querySelector('[data-prts-region="frame"]')
      frame.style.gridTemplateColumns = '0 minmax(0, 1fr) 0'
      frame.setAttribute('data-sidebar-collapsed', '')
    }
    document.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    document.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
    const { theme, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    if (style === 'native') {
      theme.setTheme('light')
      sessionFaces.permissions.set({ currentValue: 'danger-full-access' })
    }
  }, style)
  await expect(layer).toHaveAttribute('data-prts-conversation-signal', 'gaze')
  // Seeking CSS animations doesn't pause the cleanup timer.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  await expect(layer).toHaveCSS('pointer-events', 'none')
  await expect(layer).toHaveAttribute('aria-hidden', 'true')
  const surface = await layer.evaluate(node => {
    for (const animation of node.getAnimations({ subtree: true })) {
      animation.pause()
      animation.currentTime = 4700
    }
    const visual = node.querySelector('[data-prts-signal-eye]')
    const box = visual.getBoundingClientRect()
    return [box.height > 0 && box.width > 0,
      Math.abs(box.width / box.height - 640 / 300) < .01,
      node.clientWidth >= 300]
  })
  expect(surface).toEqual([true, true, true])
  await expect(layer.locator('[data-prts-signal-eye]')).toHaveCSS('opacity', '1')
  const wallpaperOpacity = await layer.evaluate(node => {
    const root = document.documentElement
    const mode = root.getAttribute('data-prts-background-mode')
    const values = []
    for (const [layout, region] of [['full', 'full'], ['split', 'conversation']]) {
      root.setAttribute('data-prts-background-mode', layout)
      root.setAttribute('data-prts-background-' + region, '')
      values.push(getComputedStyle(node.querySelector('[data-prts-signal-eye]')).opacity)
      root.removeAttribute('data-prts-background-' + region)
    }
    if (mode === null) root.removeAttribute('data-prts-background-mode')
    else root.setAttribute('data-prts-background-mode', mode)
    return values
  })
  expect(wallpaperOpacity).toEqual(['1', '1'])
  await expect(emblem).toHaveCSS('opacity', '0')
  await page.screenshot({ path: testInfo.outputPath('signal.png') })
  const seek = time => layer.evaluate((node, time) => {
    for (const animation of node.getAnimations({ subtree: true })) animation.currentTime = time
    const aperture = node.querySelector('[data-prts-eye-opening]')
    const iris = new DOMMatrix(getComputedStyle(node.querySelector('[data-prts-eye-iris]')).transform)
    const eye = aperture.getBBox()
    const local = node.querySelector('[data-prts-signal-local]')
    const center = node.querySelector('[data-prts-eye-core] ellipse')
    const pupil = iris.transformPoint(new DOMPoint(center.cx.baseVal.value, center.cy.baseVal.value))
    const diamond = node.querySelector('[data-prts-eye-diamond]').getBBox()
    return {
      irisX: iris.e,
      irisY: iris.f,
      pupilFromInnerCorner: (pupil.x - eye.x) / eye.width,
      diamondTipsVisible: [diamond.y, diamond.y + diamond.height].every(y =>
        aperture.isPointInFill(new DOMPoint(pupil.x, y + iris.f))),
      // Track the rim below the iris. The corners change height independently.
      lowerY: node.querySelector('[data-prts-eye-lower]').getPointAtLength(190).y,
      lash: getComputedStyle(node.querySelector('[data-prts-eye-lash]')).d,
      tips: getComputedStyle(node.querySelector('[data-prts-eye-lashes]')).d,
      opacity: Number(getComputedStyle(node.querySelector('[data-prts-signal-eye]')).opacity),
      distortion: getComputedStyle(node, '::before').backdropFilter,
      strength: Number(getComputedStyle(node, '::before').opacity),
      eyeBreak: getComputedStyle(local, '::before').backdropFilter,
      textBreak: getComputedStyle(local, '::after').backdropFilter,
      lag: Number(getComputedStyle(node.querySelector('[data-prts-eye-lag]')).opacity),
      delayedX: new DOMMatrix(getComputedStyle(node.querySelector('[data-prts-eye-delayed]')).transform).e,
      noise: Number(getComputedStyle(node, '::after').opacity),
      visible: aperture.isPointInFill(pupil),
      // The closed lid is curved, so its bounding box has height even at zero aperture.
      height: Array.from({ length: 90 }, (_, i) => 40 + i * 2)
        .filter(y => aperture.isPointInFill(new DOMPoint(276, y))).length,
      glow: Number(getComputedStyle(node.querySelector('[data-prts-eye-glow]')).opacity),
    }
  }, time)
  const interferenceEdges = () => layer.evaluate(node => {
    const layer = node.getBoundingClientRect()
    const scroll = document.querySelector('[data-conversation-scroll]').getBoundingClientRect()
    const seat = document.querySelector('[data-composer-seat]').getBoundingClientRect()
    return Math.max(...['::before', '::after', 'local'].flatMap(pseudo => {
      const style = pseudo === 'local'
        ? getComputedStyle(node.querySelector('[data-prts-signal-local]'))
        : getComputedStyle(node, pseudo)
      return [
        layer.top + parseFloat(style.top) - scroll.top,
        layer.right - parseFloat(style.right) - scroll.right,
        layer.bottom - parseFloat(style.bottom) - seat.top,
        layer.left + parseFloat(style.left) - scroll.left,
      ].map(Math.abs)
    }))
  })
  const draft = page.locator('[data-composer-seat] textarea')
  const initialTop = (await draft.boundingBox()).y
  for (const time of [300, 8600]) {
    if (time === 8600) {
      await draft.evaluate(input => { input.style.height = '150px' })
      expect((await draft.boundingBox()).y).toBeLessThan(initialTop)
    }
    const burst = await seek(time)
    expect(burst.distortion).toContain('prts-signal-fringe')
    expect(burst.noise).toBeGreaterThan(0)
    expect(burst.opacity).toBeGreaterThan(0)
    expect(burst.opacity).toBeLessThan(1)
    await expect.poll(interferenceEdges).toBeLessThan(1)
    if (time === 300) await page.screenshot({ path: testInfo.outputPath('interference.png') })
  }
  await draft.evaluate(input => { input.style.removeProperty('height') })
  const shift = await seek(90)
  expect(shift.distortion).toContain('prts-signal-shift')
  expect(shift.noise).toBe(0)
  expect((await seek(230)).textBreak).toContain('prts-signal-tear')
  expect((await seek(1350)).textBreak).toContain('prts-signal-blocks')
  // Check the actual sampled pixels. A valid filter URL can still paint
  // nothing if an SVG primitive accidentally clips the rest of the merge.
  const eyeClip = await layer.locator('[data-prts-signal-eye]').boundingBox()
  for (const [ms, filter] of [[2130, 'tear'], [3550, 'blocks']]) {
    expect((await seek(ms)).eyeBreak).toContain('prts-signal-' + filter)
    const sample = async style => sharp(await page.screenshot({ clip: eyeClip, style })).raw().toBuffer()
    const broken = await sample()
    const intact = await sample('[data-prts-signal-local] { visibility: hidden !important; }')
    const changed = broken.filter((value, i) => Math.abs(value - intact[i]) > 12).length
    expect(changed).toBeGreaterThan(broken.length * .003)
    expect(changed).toBeLessThan(broken.length * .15)
  }
  // The transcript stays slightly out of register, without grain during the gaze.
  for (const time of [800, 1100, 2250, 3100, 3900, 4900, 5750, 6600, 7200, 8100]) {
    const signal = await seek(time)
    expect(signal.noise).toBe(0)
    expect(signal.distortion).toContain('prts-signal-fringe')
    expect(signal.strength).toBeGreaterThan(0)
    expect(signal.strength).toBeLessThan(shift.strength)
  }
  expect((await seek(1100)).distortion).toContain('prts-signal-shift')
  expect((await seek(9000)).strength).toBe(0)
  await expect(layer.locator('img')).toHaveCount(0)
  const diamond = layer.locator('[data-prts-eye-diamond]')
  await expect(diamond).toHaveCount(1)
  // Sample the resting lashes before the tremor, away from the first opening frame.
  const closed = await seek(630)
  await page.screenshot({ path: testInfo.outputPath('closed.png') })
  const tremor = await seek(780)
  expect(tremor.lash).not.toBe(closed.lash)
  expect(tremor.height).toBeLessThanOrEqual(1)
  const opening = await seek(1800)
  expect((await seek(1710)).height).toBe(opening.height)
  expect((await seek(1890)).height).toBe(opening.height)
  await page.screenshot({ path: testInfo.outputPath('opening.png') })
  const raised = await seek(2500)
  const settled = await seek(2600)
  expect(raised.height).toBe(settled.height)
  expect(raised.tips).not.toBe(settled.tips)
  expect(closed.lowerY).toBeLessThan(opening.lowerY)
  expect(opening.lowerY).toBeLessThan(raised.lowerY)
  const nasal = await seek(3000)
  const lagged = await seek(2900)
  expect(lagged.lag).toBe(1)
  expect(lagged.delayedX - lagged.irisX).toBeGreaterThan(30)
  expect((await seek(3050)).lag).toBe(0)
  // Compare the same opaque part of the iris with and without the
  // interference. Filtering only the chat behind it would leave it identical.
  await seek(3270)
  const clip = await diamond.boundingBox()
  const pixels = async style => sharp(await page.screenshot({ clip, style })).raw().toBuffer()
  const distorted = await pixels()
  const original = await pixels('[data-prts-conversation-signal]::before { visibility: hidden !important; }')
  expect(distorted.filter((value, i) => Math.abs(value - original[i]) > 4).length).toBeGreaterThan(30)
  const high = await seek(3550)
  expect((await seek(3200)).irisX).toBe(nasal.irisX)
  expect((await seek(4100)).irisY).toBe(high.irisY)
  expect(nasal.irisX).toBeLessThan(settled.irisX - 30)
  expect(high.irisX).toBeGreaterThan(nasal.irisX + 30)
  expect(high.irisY).toBeLessThan(nasal.irisY - 15)
  expect(high.height).toBeGreaterThan(nasal.height)
  const open = await seek(4500)
  expect(open.eyeBreak).toBe('none')
  expect(open.lag).toBe(0)
  expect(open.distortion).not.toContain('prts-signal-shift')
  expect(nasal.irisX).toBeLessThan(open.irisX)
  expect(nasal.pupilFromInnerCorner).toBeGreaterThan(.3)
  expect(high.irisY).toBeLessThan(open.irisY)
  // Her left eye stays on the nasal side (screen left) even while searching.
  for (const pose of [opening, raised, settled, high]) {
    expect(pose.pupilFromInnerCorner).toBeLessThan(.5)
    expect(pose.pupilFromInnerCorner).toBeGreaterThan(open.pupilFromInnerCorner)
  }
  // A level gaze leaves room for both tips of the diamond between the lids.
  expect(open.pupilFromInnerCorner).toBeGreaterThan(.43)
  expect(open.pupilFromInnerCorner).toBeLessThan(.46)
  expect(open.diamondTipsVisible).toBe(true)
  expect(high.irisX - open.irisX).toBeGreaterThan(15)
  expect(raised.irisY - open.irisY).toBeGreaterThan(20)
  expect(open.height).toBe(raised.height)
  const recognition = await seek(4800)
  expect(recognition.eyeBreak).toBe('none')
  expect(recognition.distortion).not.toContain('prts-signal-shift')
  expect(recognition.irisX).toBe(open.irisX)
  expect(recognition.irisY).toBe(open.irisY)
  expect(recognition.diamondTipsVisible).toBe(true)
  expect(recognition.height).toBeGreaterThan(open.height + 8)
  const held = await seek(5100)
  expect(held.height).toBe(recognition.height)
  expect(held.irisX).toBe(recognition.irisX)
  // Only the pupil contracts. The single diamond stays the same size as it lights up.
  const outline = await diamond.boundingBox()
  const lit = await diamond.evaluate(node => Number(getComputedStyle(node).opacity))
  const pupil = layer.locator('[data-prts-eye-core]')
  const contracted = await pupil.boundingBox()
  const glance = await seek(5640)
  expect(Math.abs(glance.irisX - open.irisX)).toBeGreaterThan(0)
  expect(Math.abs(glance.irisX - open.irisX)).toBeLessThan(5)
  expect(await diamond.evaluate(node => Number(getComputedStyle(node).opacity))).toBeLessThan(lit)
  expect((await diamond.boundingBox()).width).toBeCloseTo(outline.width, 2)
  expect((await pupil.boundingBox()).width).toBeGreaterThan(contracted.width)
  expect([closed.opacity, opening.opacity, open.opacity]).toEqual([1, 1, 1])
  expect(closed.visible).toBe(false)
  expect(open.visible).toBe(true)
  expect(closed.height).toBeLessThanOrEqual(1)
  expect(opening.height).toBeGreaterThan(closed.height)
  expect(opening.height).toBeLessThan(open.height)
  expect(recognition.glow).toBeGreaterThan(opening.glow)
  // Surprise softens while the gaze stays on the viewer. Only then
  // does the cheek rise, and the smile lasts longer than a blink.
  expect(glance.height).toBeLessThan(recognition.height)
  expect(glance.height).toBeGreaterThan(open.height)
  expect(glance.lowerY).toBeCloseTo(open.lowerY)
  const forming = await seek(6000)
  const smile = await seek(6500)
  expect(forming.lowerY).toBeLessThan(glance.lowerY)
  expect(forming.lowerY).toBeGreaterThan(smile.lowerY)
  expect(smile.lowerY).toBeLessThan(recognition.lowerY - 15)
  expect(smile.height).toBeLessThan(open.height)
  expect(smile.visible).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('smile.png') })
  const lingering = await seek(7200)
  expect(lingering.height).toBe(smile.height)
  expect(lingering.lowerY).toBeCloseTo(smile.lowerY)
  expect(lingering.visible).toBe(true)
  expect(Math.abs(lingering.irisX - open.irisX)).toBeLessThan(3)
  const relaxed = await seek(7560)
  expect(relaxed.lowerY).toBeGreaterThan(smile.lowerY + 15)
  expect(relaxed.height).toBeLessThan(smile.height)
  const closing = await seek(7700)
  expect(closing.height).toBeLessThan(relaxed.height)
  expect(closing.height).toBeGreaterThan(1)
  expect((await seek(8150)).eyeBreak).toContain('prts-signal-tear')
  const farewell = await seek(8100)
  expect(farewell.lowerY).toBeCloseTo(closed.lowerY)
  expect(farewell.lash).toBe(closed.lash)
  expect(farewell.tips).toBe(closed.tips)
  expect(farewell.height).toBeLessThanOrEqual(1)
  expect(farewell.visible).toBe(false)
  expect(farewell.opacity).toBe(1)
  expect(farewell.noise).toBe(0)
  await page.screenshot({ path: testInfo.outputPath('farewell.png') })
  const fading = await seek(8600)
  expect(fading.height).toBeLessThanOrEqual(1)
  expect(fading.opacity).toBeGreaterThan(0)
  expect(fading.opacity).toBeLessThan(1)
  await seek(4800)
  await page.clock.resume()
  expect(requests).toEqual([])

  // Put the real composer under the eye. Probe paint order with hit testing
  // briefly enabled, then exercise the unmodified overlay with mouse input.
  const point = await layer.evaluate(node => {
    const scroll = document.querySelector('[data-conversation-scroll]')
    scroll.style.cssText = 'height:75vh;overflow:auto'
    const spacer = document.createElement('div')
    spacer.style.height = '150vh'
    scroll.append(spacer)
    const seat = scroll.querySelector('[data-composer-seat]')
    const input = seat.querySelector('textarea').getBoundingClientRect()
    const eye = node.querySelector('[data-prts-eye-core]').getBoundingClientRect()
    const x = eye.x + eye.width / 2, y = eye.y + eye.height / 2
    seat.style.translate = `${x - input.x - input.width / 2}px ${y - input.y - input.height / 2}px`
    node.style.pointerEvents = 'auto'
    const onTop = node.contains(document.elementFromPoint(x, y))
    node.style.removeProperty('pointer-events')
    return { x, y, onTop }
  })
  expect(point.onTop).toBe(true)
  await page.mouse.click(point.x, point.y)
  await expect(page.locator('[data-composer-seat] textarea')).toBeFocused()
  await page.mouse.wheel(0, 120)
  await expect.poll(() => page.locator('[data-conversation-scroll]').evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([
    ['fixture-session', { running: true, pendingInteraction: { kind: 'approval' } }],
  ])))
  await expect(layer).toHaveCount(0)
  await expect(emblem).toHaveCSS('opacity', initialOpacity)
})
