import {expect, test} from '@playwright/test'
import sharp from 'sharp'
import { setTimeout as delay } from 'node:timers/promises'

async function mount(page, scheme, motion, sessionFlow = true) {
  await page.emulateMedia({colorScheme:scheme, reducedMotion:'no-preference'})
  await page.addInitScript(value => {
    if (!localStorage.getItem('prtsFixtureNativeConfig')) localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({revision:1,value}))
  }, {enabled:true, bootAnimation:false, motion, sessionFlow, sessionGlow:true})
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow', sessionFlow ? 'on' : 'off')
  if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  if (await page.locator('html').getAttribute('data-prts-scheme') !== scheme) await page.locator('[data-prts-scheme-toggle]').click()
  await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
  await page.mouse.move(900, 800)
}
async function openEffectSettings(page) {
  await page.locator('[data-prts-rail-brand]').click()
  await page.locator('#prts-tab-flow').click()
}
async function choosePlayback(page, name) {
  await page.getByRole('combobox', {name:'播放模式', exact:true}).click()
  await page.getByRole('option', {name, exact:true}).click()
}
async function chooseEffect(page, name) {
  await page.getByRole('combobox', {name:'动效样式', exact:true}).click()
  await page.getByRole('option', {name, exact:true}).click()
}
async function setEffect(page, name) {
  await openEffectSettings(page)
  await chooseEffect(page, name)
  await page.keyboard.press('Escape')
  await page.mouse.move(900, 800)
}
const paths = page => page.locator('[data-prts-session-lifeline-layer]').evaluateAll(nodes => nodes.map(node => node.getAttribute('d')))

for (const width of [1440, 390]) {
  test(`the current-session effect popup aligns with its trigger at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800})
    await mount(page, 'dark', 'reduced')
    await openEffectSettings(page)
    await expect(page.getByRole('heading', {name:'当前会话动效', exact:true})).toBeVisible()
    const trigger = page.getByRole('combobox', {name:'动效样式', exact:true})
    await trigger.click()
    const [labelBox, triggerBox, popupBox] = await Promise.all([
      page.locator('[data-prts-setting-row="sessionFlowStyle"] strong').boundingBox(),
      trigger.boundingBox(),
      page.getByRole('listbox', {name:'动效样式', exact:true}).boundingBox(),
    ])
    expect(labelBox.x + labelBox.width).toBeLessThan(triggerBox.x)
    expect(labelBox.y + labelBox.height / 2).toBeCloseTo(triggerBox.y + triggerBox.height / 2, 0)
    expect(popupBox.x).toBeCloseTo(triggerBox.x, 0)
    expect(popupBox.width).toBeCloseTo(triggerBox.width, 0)
  })
}

for (const scheme of ['dark', 'light']) for (const motion of ['full', 'reduced']) {
  test('disabling flow hides selected and reselected cards without suppressing hover feedback (' + scheme + ', ' + motion + ')', async ({page}) => {
    await mount(page, scheme, motion)
    await setEffect(page, '会话流线')
    const row = page.locator('[data-prts-session-row]'), line = row.locator('[data-prts-session-lifeline]')
    await expect(line).toHaveCSS('opacity', '0.98')
    await openEffectSettings(page)
    await choosePlayback(page, '关闭动效')
    await page.keyboard.press('Escape')
    await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow', 'off')
    await expect(line).toHaveCSS('opacity', '0')
    for (const selection of ['native', 'optimistic', 'deselected']) {
      await row.evaluate((node, selection) => {
        node.setAttribute('aria-selected', String(selection !== 'optimistic'))
        if (selection === 'native') node.removeAttribute('data-prts-selection-target')
        else node.setAttribute('data-prts-selection-target', String(selection === 'optimistic'))
      }, selection)
      await row.click({position:{x:70, y:15}})
      await page.mouse.move(900, 800)
      await expect(line).toHaveCSS('opacity', '0')
    }
    await row.evaluate(node => { node.setAttribute('aria-selected', 'true'); node.removeAttribute('data-prts-selection-target') })
    await page.waitForTimeout(200)
    const paused = await paths(page)
    await page.waitForTimeout(200)
    expect(await paths(page)).toEqual(paused)
    await row.hover()
    await expect(line).toHaveCSS('opacity', '0')
    await expect(row.locator('[data-prts-session-pickup]')).toHaveCSS('opacity', '0.58')
    await page.mouse.move(900, 800)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow', 'off')
    await page.mouse.move(900, 800)
    await expect(line).toHaveCSS('opacity', '0')
    if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
    await openEffectSettings(page)
    await choosePlayback(page, '智能节能')
    await expect(page.getByRole('combobox', {name:'动效样式'})).toHaveText('会话流线')
    await page.keyboard.press('Escape')
    await page.mouse.move(900, 800)
    await expect(line).toHaveCSS('opacity', '0.98')
    if (motion === 'full') {
      const before = await paths(page)
      await expect.poll(() => paths(page)).not.toEqual(before)
    }
  })
}
test('playback mode persists independently of style, with speed controls only for moving effects', async ({ page }) => {
  await mount(page, 'dark', 'system')
  await openEffectSettings(page)
  const menu = page.getByRole('combobox', { name: '播放模式' })
  const note = page.locator('#prts-sessionPlayback-note')
  const speed = page.getByLabel('当前会话动效速度')
  await expect(menu).toHaveText('智能节能')
  await expect(note).toContainText('15 秒')
  await choosePlayback(page, '始终节能')
  await expect(speed).toBeHidden()
  await expect(note).toContainText('粒子静止')
  await chooseEffect(page, '会话流线')
  await expect(speed).toBeVisible()
  await expect(note).toContainText('12 帧')
  await chooseEffect(page, '电弧脉冲')
  await expect(speed).toBeHidden()
  await expect(note).toContainText('水平线')
  await expect(page.locator('[data-prts-session-electricity] line')).toHaveCSS('opacity', '1')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.prtsFixtureNativeConfig).value.sessionFlowStyle)).toBe('electric')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-playback', 'eco')
  await openEffectSettings(page)
  await expect(menu).toHaveText('始终节能')
  await choosePlayback(page, '持续播放')
  await expect(speed).toBeVisible()
  await expect(page.locator('[data-prts-session-electricity] line')).toHaveCSS('opacity', '0')
  await choosePlayback(page, '关闭动效')
  await expect(page.getByRole('combobox', { name: '动效样式' })).toBeHidden()
  await expect(page.locator('[data-prts-session-electricity]')).toHaveCount(0)
  await choosePlayback(page, '智能节能')
  await expect(page.getByRole('combobox', { name: '动效样式' })).toHaveText('电弧脉冲')
})

test('upgrading an enabled flow-only profile shows sand until another effect is saved', async ({page}) => {
  await mount(page, 'dark', 'system')
  await expect(page.locator('[data-prts-session-resonance]')).toBeVisible()
  await openEffectSettings(page)
  const selector = page.getByRole('combobox', {name:'动效样式', exact:true})
  await expect(selector).toHaveText('声振粒子')
  const glow = page.getByRole('switch', {name:'动效辉光', exact:true})
  await expect(glow).toBeHidden()
  await expect(page.locator('[data-prts-grain-bed]')).toHaveCSS('box-shadow', 'none')
  await chooseEffect(page, '会话流线')
  await expect(glow).toBeChecked()
  await glow.click()
  await chooseEffect(page, '声振粒子')
  await expect(glow).toBeHidden()
  await expect(page.locator('[data-prts-grain-bed]')).toHaveCSS('box-shadow', 'none')
  await chooseEffect(page, '会话流线')
  await expect(glow).not.toBeChecked()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow-style', 'flow')
  await expect(page.locator('[data-prts-session-resonance]')).toHaveCount(0)
})

for (const scheme of ['dark', 'light']) test('saved off preference hides the initial current card (' + scheme + ')', async ({page}) => {
  await mount(page, scheme, 'full', false)
  await expect(page.locator('[data-prts-session-resonance]')).toHaveCount(0)
  await expect(page.locator('[data-prts-session-lifeline]')).toHaveCSS('opacity', '0')
  await page.mouse.move(900, 800)
  const initial = await paths(page)
  await page.waitForTimeout(250)
  expect(await paths(page)).toEqual(initial)
})

test('plays the saved electric style without rewriting SVG paths and pauses when the card is obscured', async ({page}) => {
  await mount(page, 'dark', 'system', false)
  await openEffectSettings(page)
  await choosePlayback(page, '智能节能')
  await chooseEffect(page, '电弧脉冲')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-prts-session-flow', 'on')
  await expect(html).toHaveAttribute('data-prts-session-flow-style', 'electric')
  await expect(page.locator('[data-prts-setting-row="sessionFlowPalette"]')).toBeHidden()
  await expect(page.locator('#prts-page-flow').getByRole('button', {name:/音源|音频/})).toHaveCount(0)
  await expect(page.locator('[data-prts-setting-row="sessionGlow"]')).toBeHidden()
  const speed = page.getByLabel('当前会话动效速度')
  await speed.fill('1.5')
  await speed.dispatchEvent('change')
  await page.keyboard.press('Escape')
  await page.mouse.move(900, 800)

  const row = page.locator('[data-prts-session-row]')
  const strand = row.locator('[data-prts-electricity-strand="0"]')
  const playState = () => strand.evaluate(node => node.getAnimations()[0]?.playState)
  await expect.poll(playState).toBe('running')
  await expect.poll(() => strand.evaluate(node => node.getAnimations()[0].playbackRate)).toBe(1.5)
  const observed = await strand.evaluate(async node => {
    let pathWrites = 0
    const countWrites = new MutationObserver(records => { pathWrites += records.length })
    countWrites.observe(node, {attributes:true, attributeFilter:['d']})
    const initial = getComputedStyle(node).d
    await new Promise(resolve => setTimeout(resolve, 200))
    const final = getComputedStyle(node).d
    countWrites.disconnect()
    return {pathWrites, animated:initial !== final}
  })
  expect(observed).toEqual({pathWrites:0, animated:true})

  await row.hover()
  await expect.poll(playState).toBe('paused')
  await page.mouse.move(900, 800)
  await expect.poll(playState).toBe('running')
  await row.evaluate(node => { node.style.display = 'none' })
  await expect.poll(playState).toBe('paused')
  await row.evaluate(node => { node.style.removeProperty('display') })
  await expect.poll(playState).toBe('running')

  await page.reload()
  await expect(html).toHaveAttribute('data-prts-session-flow-style', 'electric')
  await expect.poll(playState).toBe('running')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect.poll(() => strand.evaluate(node => node.getAnimations().length)).toBe(0)
  await expect(strand).toHaveAttribute('d', /^M .* L /)
  await openEffectSettings(page)
  await expect(page.getByRole('combobox', {name:'动效样式', exact:true})).toHaveText('电弧脉冲')
  await chooseEffect(page, '会话流线')
  await expect(html).toHaveAttribute('data-prts-session-flow-style', 'flow')
  await expect(page.locator('[data-prts-setting-row="sessionFlowPalette"]')).toBeVisible()
})

for (const [width, scheme] of [[1440, 'dark'], [390, 'light']]) {
  test(`electric arc preserves the reference peak and quiet passages at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800})
    await mount(page, scheme, 'full')
    await setEffect(page, '电弧脉冲')
    const arc = page.locator('[data-prts-electricity-strand="0"]')
    await expect.poll(() => arc.evaluate(node => node.getAnimations().length)).toBe(1)

    const sample = await arc.evaluate(node => {
      const animation = node.getAnimations()[0]
      animation.pause()
      const count = animation.effect.getKeyframes().length - 1
      const duration = animation.effect.getTiming().duration
      const transform = node.parentNode.transform.baseVal.consolidate().matrix
      const heights = []
      let top = Infinity
      for (let i = 0; i < count; i++) {
        animation.currentTime = duration * i / count
        const bounds = node.getBBox()
        const rise = -bounds.y * transform.d
        heights.push(rise / (bounds.width * transform.a))
        top = Math.min(top, transform.f - rise)
      }
      heights.sort((a, b) => a - b)
      return {duration, peak:heights.at(-1), quiet:heights[Math.floor(count / 10)], top}
    })
    expect(sample.duration).toBeGreaterThan(7500)
    // The tallest spike rises 52 pixels over the reference's 704-pixel span.
    expect(sample.peak).toBeCloseTo(52 / 704, 2)
    expect(sample.quiet).toBeLessThan(.02)
    expect(sample.top).toBeGreaterThanOrEqual(1)
  })
}

test('electric highlights stay visible at the crest and fade through a continuous loop', async ({page}) => {
  await mount(page, 'dark', 'full')
  await setEffect(page, '电弧脉冲')
  const row = page.locator('[data-prts-session-row]')
  const arc = row.locator('[data-prts-electricity-strand="1"]')
  await expect.poll(() => arc.evaluate(node => node.getAnimations().length)).toBe(1)
  const levels = await arc.evaluate(node => {
    const animation = node.getAnimations()[0]
    const frames = animation.effect.getKeyframes()
    const peak = frames.reduce((best, frame) => +frame.opacity > +best.opacity ? frame : best)
    for (const strand of node.parentNode.getAnimations({subtree:true})) {
      strand.pause()
      strand.currentTime = peak.computedOffset * animation.effect.getTiming().duration
    }
    return frames.map(frame => Number(frame.opacity))
  })
  expect(Math.min(...levels)).toBeLessThan(.1)
  expect(Math.max(...levels)).toBeGreaterThan(.55)
  expect(levels.at(-1)).toBe(levels[0])
  for (let i = 1; i < levels.length; i++) expect(Math.abs(levels[i] - levels[i - 1])).toBeLessThan(.18)

  // Compare the actual SVG paint at card size with and without the masked highlight.
  const clip = await row.locator('[data-prts-session-lifeline]').boundingBox()
  const pixels = async () => sharp(await page.screenshot({clip})).removeAlpha().raw().toBuffer()
  const lit = await pixels()
  await arc.evaluate(node => { node.style.visibility = 'hidden' })
  const unlit = await pixels()
  expect(lit.filter((value, i) => value - unlit[i] > 8).length).toBeGreaterThan(10)
})

test('electric strands interpolate through shape changes and the loop seam', async ({page}) => {
  await mount(page, 'dark', 'full')
  await setEffect(page, '电弧脉冲')
  const strands = page.locator('[data-prts-electricity-strand]')
  await expect.poll(() => strands.first().evaluate(node => node.getAnimations().length)).toBe(1)
  const interpolated = await strands.evaluateAll(nodes => nodes.map(node => {
    const animation = node.getAnimations()[0]
    animation.pause()
    const count = animation.effect.getKeyframes().length - 1
    const interval = animation.effect.getTiming().duration / count
    function shapeAt(pose) {
      animation.currentTime = pose * interval
      return getComputedStyle(node).d
    }
    return [0, count - 1].every(i => {
      const start = shapeAt(i)
      const end = shapeAt(i + 1)
      return [i + .25, i + .75].every(time => {
        const intermediate = shapeAt(time)
        return intermediate !== start && intermediate !== end
      })
    })
  }))
  expect(interpolated).toEqual([true, true, true])
})

test('visible sand keeps the same animation across separate scroll bursts', async ({ page }) => {
  await mount(page, 'dark', 'full')
  const grains = page.locator('[data-prts-sand-frames]')
  await expect(grains).toBeVisible()
  const result = await grains.evaluate(async node => {
    const tree = node.closest('[role="tree"]')
    const animation = node.getAnimations()[0]
    await animation.ready
    const start = animation.currentTime
    let changes = 0
    const observer = new MutationObserver(records => { changes += records.length })
    observer.observe(node, { attributes: true, attributeFilter: ['hidden'] })
    for (let i = 0; i < 3; i++) {
      tree.dispatchEvent(new Event('scroll'))
      if (node.hidden || animation.playState !== 'running') return 'paused'
      await new Promise(resolve => setTimeout(resolve, 160))
    }
    observer.disconnect()
    return { changes, same: node.getAnimations()[0] === animation, advanced: animation.currentTime > start }
  })
  expect(result).toEqual({ changes: 0, same: true, advanced: true })
})

test('idle sand keeps moving without recalculating styles on each display frame', async ({ page, context }) => {
  await mount(page, 'dark', 'full')
  const grains = page.locator('[data-prts-sand-frames]')
  const position = () => grains.evaluate(node => getComputedStyle(node).transform)
  await expect(grains).toBeVisible()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const recalcs = async () => (await cdp.send('Performance.getMetrics')).metrics
    .find(metric => metric.name === 'RecalcStyleCount').value
  // Let the sidebar's entrance transitions finish before sampling idle frames.
  await delay(1600)
  const start = await position()
  const before = await recalcs()
  // Playwright page actions take trace snapshots that can force style resolution.
  await delay(1200)
  const count = (await recalcs()) - before
  expect(await position()).not.toBe(start)
  expect(count).toBeLessThanOrEqual(2)
  await cdp.detach()
})

test('drum strikes raise a different crest over a moving sand bed and settle back into a fine line', async ({page}) => {
  await mount(page, 'light', 'system')
  await setEffect(page, '电弧脉冲')
  await setEffect(page, '声振粒子')
  await expect(page.locator('[data-prts-session-electricity]')).toHaveCount(0)
  const sand = page.locator('[data-prts-session-resonance]')
  const grains = sand.locator('[data-prts-sand-frames]')
  const state = () => grains.evaluate(node => node.getAnimations()[0]?.playState)
  await expect.poll(state).toBe('running')
  const row = sand.locator('xpath=ancestor::*[@data-prts-session-row][1]')
  const pickup = row.locator('[data-prts-session-pickup]')
  const bar = pickup.locator('[data-prts-session-pickup-bar]').first()
  await row.hover()
  await expect(pickup).toHaveCSS('opacity', '0.58')
  await expect(bar).toHaveCSS('visibility', 'visible')
  await expect(bar).toHaveCSS('animation-name', 'prts-session-pickup-sample')
  await expect(sand).toHaveCSS('opacity', '0')
  await expect.poll(state).toBe('paused')
  await page.mouse.move(900, 800)
  await expect(pickup).toHaveCSS('opacity', '0')
  await expect(bar).toHaveCSS('animation-name', 'none')
  await expect(sand).toHaveCSS('opacity', '0.98')
  await expect.poll(state).toBe('running')
  await row.evaluate(node => { node.style.display = 'none' })
  await expect.poll(state).toBe('paused')
  await row.evaluate(node => { node.style.removeProperty('display') })
  await expect.poll(state).toBe('running')
  await expect.poll(() => sand.evaluate(node => node.getAnimations({subtree:true}).length)).toBe(1)

  // Inspect the rendered card at native size. Hide unrelated artwork for pixel sampling.
  const contrast = await page.addStyleTag({content:`
    body * { visibility: hidden !important }
    [data-prts-session-resonance], [data-prts-session-resonance] * { visibility: visible !important }
    [data-prts-session-resonance] { background: black !important; color: white !important; opacity: 1 !important }
  `})
  async function pixelsAt(time) {
    await grains.evaluate((node, t) => {
      const animation = node.getAnimations()[0]
      animation.playbackRate = 0
      animation.currentTime = t
    }, time)
    return sharp(await sand.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true})
  }
  const resting = await pixelsAt(0)
  function bedCoverage(fraction) {
    const { data, info } = resting
    const x = Math.floor(info.width * fraction)
    let sum = 0
    for (let y = 0; y < info.height; y++) sum += data[(y * info.width + x) * info.channels]
    return sum
  }
  for (const edge of [.03, .97]) {
    expect(bedCoverage(edge)).toBeLessThan(bedCoverage(.5) * .65)
  }
  const bed = sand.locator('[data-prts-grain-bed]')
  await bed.evaluate(node => { node.hidden = true })
  async function profile(time) {
    const {data, info} = await pixelsAt(time)
    const peaks = Array(8).fill(0)
    // Ignore fractional clip edges when measuring airborne grains.
    for (let y = 1; y < info.height - 2; y++) {
      for (let x = 1; x < info.width - 1; x++) {
        if (data[(y * info.width + x) * info.channels] < 25) continue
        const band = Math.floor(x * 8 / info.width)
        peaks[band] = Math.max(peaks[band], info.height - y)
      }
    }
    return peaks
  }
  const rowHeight = (await row.boundingBox()).height
  for (const [time, hit] of [[440, 1], [1600, 4], [7900, 6]]) {
    const peaks = await profile(time)
    expect(peaks[hit]).toBeGreaterThan(rowHeight * .47)
    expect(Math.min(...peaks)).toBeGreaterThan(2)
    for (const [i, height] of peaks.entries()) {
      if (Math.abs(i - hit) >= 3) expect(height).toBeLessThan(peaks[hit] * .65)
    }
  }
  const fill = await profile(8800)
  expect(Math.min(fill[1], fill[6])).toBeGreaterThan(6)
  for (const t of [0, 4970, 14999]) expect(Math.max(...await profile(t))).toBe(0)
  await contrast.evaluate(node => node.remove())
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow-style', 'resonance')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect.poll(() => sand.evaluate(node => node.getAnimations({subtree:true}).length)).toBe(0)
  await expect(sand.locator('[data-prts-grain-bed]')).toBeVisible()
  await expect(sand.locator('[data-prts-grain-bed]')).toHaveCSS('height', '3px')
  await openEffectSettings(page)
  await choosePlayback(page, '关闭动效')
  await page.keyboard.press('Escape')
  await expect(sand).toHaveCount(0)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow', 'off')
  await expect(sand).toHaveCount(0)
})

test('sand suspends in the background and releases its animation when the selected card changes', async ({page}) => {
  await mount(page, 'dark', 'system')
  await setEffect(page, '声振粒子')
  const grains = page.locator('[data-prts-sand-frames]')
  const state = () => grains.evaluate(node => node.getAnimations()[0]?.playState)
  await expect.poll(state).toBe('running')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable:true, value:'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(state).toBe('paused')
  await expect(grains).toBeHidden()
  await page.evaluate(() => {
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(state).toBe('running')
  const row = page.locator('[data-prts-session-row]').first()
  for (let i = 0; i < 3; i++) {
    const animation = await grains.evaluateHandle(node => node.getAnimations()[0])
    await row.evaluate(node => { node.setAttribute('aria-selected', 'false') })
    await expect(grains).toHaveCount(0)
    expect(await animation.evaluate(value => value.playState)).toBe('idle')
    await animation.dispose()
    await row.evaluate(node => { node.setAttribute('aria-selected', 'true') })
    await expect(grains).toHaveCount(1)
    await expect.poll(state).toBe('running')
  }
})

test('sand remembers each scheme’s preset and custom color across reload', async ({page}) => {
  await mount(page, 'dark', 'full')
  await openEffectSettings(page)
  await chooseEffect(page, '声振粒子')
  const palette = page.getByRole('group', {name:'沙粒颜色', exact:true})
  const swatch = name => palette.getByRole('button', {name, exact:true})
  await expect(page.locator('[data-prts-setting-row="sessionFlowPalette"]')).toBeHidden()
  await expect(page.locator('[data-prts-setting-row="sessionFlowColors"]')).toBeHidden()
  const sand = page.locator('[data-prts-session-resonance]')
  const marks = sand.locator('[data-prts-grain-bed], [data-prts-sand-frames]')
  const inks = () => marks.evaluateAll(paths => [...new Set(paths.map(path => getComputedStyle(path).backgroundColor))])
  await expect(marks).toHaveCount(2)
  await expect(swatch('宝蓝色')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(inks).toEqual(['rgb(65, 105, 225)'])
  const sync = page.locator('[data-prts-sand-sync]')
  await expect(sync).toBeChecked()
  await sync.click()
  await expect(swatch('自定义沙粒颜色')).toHaveCSS('--sample', '#ffffff')
  const presets = [
    ['宝蓝色', 'rgb(65, 105, 225)'], ['白色', 'rgb(255, 255, 255)'], ['黑色', 'rgb(0, 0, 0)'],
    ['蓝色', 'rgb(59, 130, 246)'], ['绿色', 'rgb(34, 197, 94)'],
    ['黄色', 'rgb(250, 204, 21)'], ['红色', 'rgb(239, 68, 68)'],
  ]
  for (const [name, color] of presets) {
    await expect(swatch(name).locator('i')).toHaveCSS('background-color', color)
    await swatch(name).click()
    await expect(swatch(name)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(inks).toEqual([color])
  }
  const picker = page.getByRole('button', {name:'自定义沙粒颜色'})
  const editor = page.getByRole('dialog', {name:'自定义沙粒颜色'})
  await picker.click()
  await editor.getByLabel('HEX 颜色').fill('#9351df')
  await expect.poll(inks).toEqual(['rgb(147, 81, 223)'])
  await editor.getByRole('button', {name:'应用颜色'}).click()
  await picker.click()
  await editor.getByLabel('HEX 颜色').fill('#445566')
  await editor.getByRole('button', {name:'取消'}).click()
  await expect.poll(inks).toEqual(['rgb(147, 81, 223)'])
  await expect(picker).toHaveAttribute('aria-pressed', 'true')
  await swatch('绿色').click()
  await chooseEffect(page, '会话流线')
  await expect(palette).toBeHidden()
  const flow = page.locator('[data-prts-setting-row="sessionFlowPalette"]')
  await expect(flow.getByRole('button', {name:'三色'})).toHaveAttribute('aria-pressed', 'true')
  await flow.getByRole('button', {name:'金黄'}).click()
  await chooseEffect(page, '声振粒子')
  await page.reload()
  if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  await page.locator('[data-prts-scheme-toggle]').click()
  await openEffectSettings(page)
  await expect(swatch('宝蓝色')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(inks).toEqual(['rgb(65, 105, 225)'])
  await expect(picker).toHaveCSS('--sample', '#000000')
  await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', 'light')
  for (const [name, color] of presets) {
    await expect(swatch(name).locator('i')).toHaveCSS('background-color', color)
    await swatch(name).click()
    await expect.poll(inks).toEqual([color])
  }
  const savedPreset = await inks()
  await picker.click()
  await editor.getByLabel('HEX 颜色').fill('#102030')
  await expect.poll(inks).toEqual(['rgb(16, 32, 48)'])
  await editor.getByRole('button', {name:'取消'}).click()
  await expect.poll(inks).toEqual(savedPreset)
  await picker.click()
  await editor.getByRole('button', {name:'应用颜色'}).click()
  await expect(picker).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(inks).toEqual(['rgb(0, 0, 0)'])
  await page.locator('[data-prts-sand-mode="dark"]').click()
  await expect(swatch('绿色')).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveCSS('--sample', '#9351df')
  await expect.poll(inks).toEqual(['rgb(0, 0, 0)'])
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow-palette', 'amber')
})

test('sand shares the edited scheme across reload and restores the other palette when unlinked', async ({page}) => {
  await mount(page, 'dark', 'full')
  await openEffectSettings(page)
  await chooseEffect(page, '声振粒子')
  const row = page.locator('[data-prts-setting-row="sessionSandPalette"]')
  const sync = row.getByRole('switch', {name:'日夜共用'})
  const lightMode = row.getByRole('button', {name:'☀ 日间'})
  const ink = page.locator('[data-prts-grain-bed]')
  await expect(sync).toBeChecked()
  await expect(ink).toHaveCSS('background-color', 'rgb(65, 105, 225)')
  await sync.click()
  await row.getByRole('button', {name:'蓝色', exact:true}).click()
  await lightMode.click()
  await expect(ink).toHaveCSS('background-color', 'rgb(59, 130, 246)')
  await sync.click()
  await expect(lightMode).toBeHidden()
  await expect(ink).toHaveCSS('background-color', 'rgb(65, 105, 225)')
  await row.getByRole('button', {name:'绿色', exact:true}).click()
  await page.reload()
  await expect(ink).toHaveCSS('background-color', 'rgb(34, 197, 94)')
  if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  await openEffectSettings(page)
  await expect(sync).toBeChecked()
  await sync.click()
  await expect(lightMode).toHaveAttribute('aria-pressed', 'true')
  await expect(row.getByRole('button', {name:'绿色', exact:true})).toHaveAttribute('aria-pressed', 'true')
  await expect(ink).toHaveCSS('background-color', 'rgb(59, 130, 246)')
})

test('a saved electric effect uses its fixed palette in both schemes', async ({page}) => {
  await mount(page, 'dark', 'full')
  await page.evaluate(() => {
    const config = JSON.parse(localStorage.getItem('prtsFixtureNativeConfig'))
    Object.assign(config.value, {
      sessionFlowStyle: 'electric', sessionElectricPalette: 'custom',
      sessionElectricCustomColor: '#226644', sessionElectricColorLinked: true,
    })
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify(config))
  })
  await page.reload()
  const arc = page.locator('[data-prts-session-electricity]')
  const core = arc.locator('stop').nth(2)
  await expect(core).toHaveCSS('stop-color', 'rgb(101, 141, 255)')
  if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  await page.locator('[data-prts-scheme-toggle]').click()
  await expect(core).toHaveCSS('stop-color', 'rgb(96, 65, 216)')
  await openEffectSettings(page)
  await expect(page.getByRole('combobox', {name:'动效样式', exact:true})).toHaveText('电弧脉冲')
  await expect(page.getByRole('group', {name:'电流颜色', exact:true})).toHaveCount(0)
})
