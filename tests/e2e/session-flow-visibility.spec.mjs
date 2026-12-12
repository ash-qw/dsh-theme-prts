import {expect, test} from '@playwright/test'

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
      page.locator('[data-prts-setting-row="sessionEffect"] strong').boundingBox(),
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
    const row = page.locator('[data-prts-session-row]'), line = row.locator('[data-prts-session-lifeline]')
    await expect(line).toHaveCSS('opacity', '0.98')
    await setEffect(page, '关闭')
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
    await setEffect(page, '会话流线')
    await expect(line).toHaveCSS('opacity', '0.98')
    if (motion === 'full') {
      const before = await paths(page)
      await expect.poll(() => paths(page)).not.toEqual(before)
    }
  })
}
for (const scheme of ['dark', 'light']) test('saved off preference hides the initial current card (' + scheme + ')', async ({page}) => {
  await mount(page, scheme, 'full', false)
  await expect(page.locator('[data-prts-session-lifeline]')).toHaveCSS('opacity', '0')
  await page.mouse.move(900, 800)
  const initial = await paths(page)
  await page.waitForTimeout(250)
  expect(await paths(page)).toEqual(initial)
})

test('plays the saved electric style without rewriting SVG paths and pauses when the card is obscured', async ({page}) => {
  await mount(page, 'dark', 'system', false)
  await openEffectSettings(page)
  await chooseEffect(page, '蓝紫电流')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-prts-session-flow', 'on')
  await expect(html).toHaveAttribute('data-prts-session-flow-style', 'electric')
  await expect(page.locator('[data-prts-setting-row="sessionFlowPalette"]')).toBeHidden()
  await expect(page.locator('#prts-page-flow').getByRole('button', {name:/音源|音频/})).toHaveCount(0)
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
  await expect(page.getByRole('combobox', {name:'动效样式', exact:true})).toHaveText('蓝紫电流')
  await chooseEffect(page, '会话流线')
  await expect(html).toHaveAttribute('data-prts-session-flow-style', 'flow')
  await expect(page.locator('[data-prts-setting-row="sessionFlowPalette"]')).toBeVisible()
})

for (const [width, scheme] of [[1440, 'dark'], [390, 'light']]) {
  test(`electric arc preserves the reference peak and quiet passages at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800})
    await mount(page, scheme, 'full')
    await setEffect(page, '蓝紫电流')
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

test('electric strands interpolate through shape changes and the loop seam', async ({page}) => {
  await mount(page, 'dark', 'full')
  await setEffect(page, '蓝紫电流')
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

test('drum strikes raise a different crest over a moving sand bed and settle back into a fine line', async ({page}) => {
  await mount(page, 'light', 'system')
  await setEffect(page, '蓝紫电流')
  await setEffect(page, '声振粒子')
  await expect(page.locator('[data-prts-session-electricity]')).toHaveCount(0)
  const sand = page.locator('[data-prts-session-resonance]')
  const flights = sand.locator('[data-prts-sand-flight]')
  const flightState = () => flights.first().evaluate(node => node.getAnimations()[0]?.playState)
  await expect.poll(flightState).toBe('running')
  const row = sand.locator('xpath=ancestor::*[@data-prts-session-row][1]')
  await row.hover()
  await expect(row.locator('[data-prts-session-lifeline]')).toHaveCSS('opacity', '0.98')
  await expect(row.locator('[data-prts-session-pickup]')).toBeHidden()
  await expect.poll(flightState).toBe('running')
  await page.mouse.move(900, 800)
  const sample = await sand.evaluate(node => {
    const bed = node.querySelector('[data-prts-grain-bed]')
    const flights = [...node.querySelectorAll('[data-prts-sand-flight]')]
    const timelines = flights.map(flight => flight.getAnimations()[0])
    for (const animation of timelines) animation.pause()
    function profile(time) {
      for (const animation of timelines) animation.currentTime = time
      const bands = Array.from({length:8}, () => [])
      for (const flight of flights) {
        if (getComputedStyle(flight).visibility === 'hidden') continue
        const matrix = bed.getScreenCTM().inverse().multiply(flight.getScreenCTM())
        for (const path of flight.children) {
          for (const [, x, y] of path.getAttribute('d').matchAll(/M([\d.]+) (-[\d.]+)h/g)) {
            const point = new DOMPoint(+x, +y).matrixTransform(matrix)
            if (point.y < 0) bands[Math.floor(point.x / 22)].push(-point.y)
          }
        }
      }
      return bands.map(band => {
        band.sort((a, b) => a - b)
        return { upperQuartile: band[Math.floor(band.length * .75)] ?? 0, top: band.at(-1) ?? 0 }
      })
    }
    return {
      silence: profile(4970), rest: profile(0), end: profile(timelines[0].effect.getTiming().duration - 1),
      scaleY: bed.getScreenCTM().d,
      rowHeight: node.closest('[data-prts-session-row]').getBoundingClientRect().height,
      left: profile(440), middle: profile(1600), right: profile(7900), falling: profile(2110),
    }
  })
  expect(sample.end).toEqual(sample.rest)
  expect(sample.silence).toEqual(sample.rest)
  for (const band of sample.rest) expect(band.top).toBe(0)
  for (const [strike, impact] of [[sample.left, 1], [sample.middle, 4], [sample.right, 6]]) {
    const crest = strike[impact].top
    expect(crest).toBeGreaterThan(12)
    expect(crest).toBeLessThan(27)
    for (const [i, band] of strike.entries()) {
      expect(band.upperQuartile).toBeGreaterThan(1.2)
      if (Math.abs(i - impact) >= 3) expect(band.top).toBeLessThan(crest * .6)
    }
  }
  expect(sample.middle[4].top * sample.scaleY).toBeGreaterThan(sample.rowHeight * .47)
  expect(sample.falling[4].top).toBeLessThan(sample.middle[4].top)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-prts-session-flow-style', 'resonance')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect.poll(() => sand.evaluate(node => node.getAnimations({subtree:true}).length)).toBe(0)
  await expect(flights.first()).toBeHidden()
  const bed = sand.locator('[data-prts-grain-bed]')
  await expect(bed).toBeVisible()
  expect(await bed.evaluate(node => node.getBBox().height)).toBeLessThan(1)
  await setEffect(page, '会话流线')
  await expect(sand).toHaveCount(0)
})

test('drum strikes overlap without changing an airborne grain’s trajectory', async ({page}) => {
  await mount(page, 'dark', 'full')
  await setEffect(page, '声振粒子')
  const flights = page.locator('[data-prts-sand-flight]')
  await expect.poll(() => flights.first().evaluate(node => node.getAnimations().length)).toBe(1)
  const sample = await flights.evaluateAll(nodes => {
    const bed = nodes[0].closest('[data-prts-session-resonance]').querySelector('[data-prts-grain-bed]')
    const tracks = nodes.map(node => {
      const animation = node.getAnimations()[0]
      animation.pause()
      const start = animation.effect.getKeyframes().find(frame => frame.visibility === 'visible')
      const onset = start.offset * animation.effect.getTiming().duration
      const grains = new Map()
      for (const path of node.children) {
        for (const [, x, y] of path.getAttribute('d').matchAll(/M([\d.]+) (-[\d.]+)h/g)) grains.set(x, -Number(y))
      }
      return { node, animation, onset, grains }
    })
    const first = tracks.find(track => Math.abs(track.onset - 13.48 * 625) < 1)
    const second = tracks.find(track => Math.abs(track.onset - 13.80 * 625) < 1)
    const [x, speed] = [...first.grains].sort((a, b) => b[1] - a[1])[0]
    const elapsedAtNextHit = (second.onset - first.onset) / 1000
    const flightSeconds = 2 * speed / 200
    // Sample either side of the next hit, then follow the same grain down to the drumhead.
    const heights = [elapsedAtNextHit - .02, elapsedAtNextHit + .02, flightSeconds * .7, flightSeconds - .01].map(t => {
      for (const track of tracks) track.animation.currentTime = first.onset + t * 1000
      const matrix = bed.getScreenCTM().inverse().multiply(first.node.getScreenCTM())
      const actual = -new DOMPoint(Number(x), -speed).matrixTransform(matrix).y
      return { actual, expected:speed * t - 100 * t * t, visible:getComputedStyle(first.node).visibility === 'visible' }
    })
    second.animation.currentTime = second.onset + 20
    return {
      heights, airborneAtNextHit:flightSeconds > elapsedAtNextHit,
      doubleLaunched:second.grains.has(x), nextHitVisible:getComputedStyle(second.node).visibility === 'visible' && second.grains.size > 0,
      relaunchedAfterLanding:tracks.some(track => track.onset > first.onset + flightSeconds * 1000 && track.grains.has(x)),
    }
  })
  expect(sample.airborneAtNextHit).toBe(true)
  expect(sample.doubleLaunched).toBe(false)
  expect(sample.nextHitVisible).toBe(true)
  expect(sample.relaunchedAfterLanding).toBe(true)
  for (const {actual, expected, visible} of sample.heights) {
    expect(visible).toBe(true)
    expect(Math.abs(actual - expected)).toBeLessThan(.05)
  }
})
