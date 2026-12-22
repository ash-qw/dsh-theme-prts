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

async function startRun(page) {
  await page.evaluate(() => {
    const { sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    sessionStatus.set(new Map())
    sessionStatus.set(new Map([['fixture-session', { running: true }]]))
  })
}

for (const width of [390, 1440]) test('signal controls persist without preview or permission changes at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 })
  await mount(page)
  if (await page.locator('[data-prts-rail-launcher]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
  await page.locator('[data-prts-rail-brand]').click()
  await page.getByRole('tab', { name: '异常信号' }).click()
  const panel = page.locator('[data-prts-signal-settings]')
  const button = name => panel.getByRole('button', { name, exact: true })
  const mode = panel.getByRole('combobox', { name: '触发条件' })
  const cooldown = panel.getByRole('combobox', { name: '最短间隔' })
  await expect(mode).toHaveText('仅完全权限')
  await expect(cooldown).toHaveText('30 分钟')
  await expect(panel.getByText(/预览|彩蛋/)).toHaveCount(0)
  const slider = panel.getByRole('slider', { name: '出现频率' })
  await expect(slider).toHaveValue('15')
  await mode.click()
  await expect(page.getByRole('option')).toHaveText(['关闭', '仅完全权限', '所有权限'])
  await page.getByRole('option', { name: '关闭', exact: true }).click()
  await expect(mode).toHaveText('关闭')
  await expect(panel.getByRole('switch', { name: '完全权限信号干扰' })).toBeChecked()
  await expect(slider).toBeHidden()
  await expect(cooldown).toBeHidden()
  await mode.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(mode).toHaveText('所有权限')
  await slider.scrollIntoViewIfNeeded()
  const bounds = await slider.boundingBox()
  await page.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.up()
  await expect(panel.locator('#prts-signal-note')).toContainText('0.5 秒')
  await slider.fill('62')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '63%')
  await expect(panel.locator('output')).toHaveText('63%')
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.signalFrequency)).toBe(63)
  await button('每次').click()
  await expect(slider).toHaveValue('100')
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  await expect(cooldown).toHaveText('30 分钟')
  await expect(panel.locator('#prts-signal-note')).toContainText('不限')
  await expect(panel.locator('#prts-signalCooldown-note')).toContainText('30–31 分钟')
  await cooldown.click()
  await expect(page.getByRole('option')).toHaveText(['不限', '5 分钟', '30 分钟', '60 分钟'])
  await page.keyboard.press('Escape')
  await expect(cooldown).toHaveText('30 分钟')
  await cooldown.click()
  await page.getByRole('option', { name: '不限' }).click()
  await expect(cooldown).toHaveText('不限')
  await expect(panel.locator('#prts-signalCooldown-note')).toContainText('1–2 分钟')
  await expect.poll(() => page.evaluate(() => {
    const { nativeConfigForm, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    const { signalMode, signalCooldown, signalFrequency } = nativeConfigForm.getSnapshot().value
    return [signalMode, signalCooldown, signalFrequency, sessionFaces.permissions.getSnapshot().currentValue]
  })).toEqual(['all', 0, 100, 'workspace-write'])
  await expect(panel.locator('#prts-signal-note')).toContainText('每轮开始')
  await panel.screenshot({ path: test.info().outputPath('signal-controls.png') })
  expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
})

test('full access and its independent switch distort only the transcript or the active settings page', async ({ page }) => {
  await page.clock.install()
  await mount(page, { signalMode: 'off' })
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
    main.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    main.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map())
  })
  const change = value => page.evaluate(currentValue => {
    window.__PRTS_FIXTURE_RUNTIME__.sessionFaces.permissions.set({ currentValue })
  }, value)
  const burst = page.locator('[data-prts-permission-signal]')
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  await expect(burst).toHaveCount(0)
  await change('danger-full-access')
  await page.clock.runFor(999)
  expect(await burst.count()).toBe(0)
  await page.clock.runFor(1)
  await expect(burst).toHaveAttribute('data-prts-permission-signal', 'conversation')
  await expect(burst).toHaveCSS('pointer-events', 'none')
  const sample = await burst.evaluate(node => {
    const animations = node.getAnimations({ subtree: true })
    for (const a of animations) a.pause()
    const area = node.querySelector('div')
    const scroll = document.querySelector('[data-conversation-scroll]').getBoundingClientRect()
    const composer = document.querySelector('[data-composer-seat]').getBoundingClientRect()
    const rect = area.getBoundingClientRect()
    const sampleAt = (ms, pseudo) => {
      for (const a of animations) a.currentTime = ms
      const style = getComputedStyle(area, pseudo)
      return {
        x: parseFloat(style.left) / rect.width, y: parseFloat(style.top) / rect.height,
        width: parseFloat(style.width), height: parseFloat(style.height) / rect.height,
        opacity: Number(style.opacity), filter: style.backdropFilter,
      }
    }
    return {
      top: Math.abs(rect.top - scroll.top), bottom: Math.abs(rect.bottom - Math.min(scroll.bottom, composer.top)),
      bands: [80, 390, 780, 1160].map(ms => sampleAt(ms, '::before')),
      echoes: [165, 490, 860, 1290].map(ms => sampleAt(ms, '::after')),
      pauses: [280, 670, 1040, 1380].map(ms => sampleAt(ms, '::before').opacity + sampleAt(ms, '::after').opacity),
    }
  })
  expect(sample.top).toBeLessThan(1)
  expect(sample.bottom).toBeLessThan(1)
  expect(sample.pauses).toEqual([0, 0, 0, 0])
  for (const patch of [...sample.bands, ...sample.echoes]) {
    expect(patch.width).toBeLessThanOrEqual(640)
    expect(patch.height).toBeLessThan(.3)
    expect(patch.opacity).toBeGreaterThanOrEqual(.3)
    expect(patch.opacity).toBeLessThanOrEqual(.7)
    expect(patch.filter).toContain('prts-access-conversation-shift')
  }
  for (const [i, echo] of sample.echoes.entries()) {
    expect(echo.filter).toContain('prts-access-conversation-fringe')
    expect(Math.abs(echo.x - sample.bands[i].x)).toBeGreaterThan(.25)
  }
  expect(new Set(sample.bands.map(band => band.y)).size).toBe(4)
  // A flat wallpaper has no edges for the displacement filter to move.
  // Check the visible fragment and its limited footprint on an empty chat.
  const area = burst.locator('div')
  const clip = await area.boundingBox()
  const pixelsAt = async ms => {
    await burst.evaluate((node, ms) => {
      for (const a of node.getAnimations({ subtree: true })) a.currentTime = ms
    }, ms)
    return sharp(await page.screenshot({ clip, style: '[data-prts-permission-signal] > div { background: #1b1f25 !important; }' })).raw().toBuffer()
  }
  const clear = await pixelsAt(280)
  const peak = await pixelsAt(390)
  const changed = peak.filter((v, i) => Math.abs(v - clear[i]) > 6).length / peak.length
  expect(changed).toBeGreaterThan(.001)
  expect(changed).toBeLessThan(.02)
  await page.clock.fastForward(1400)
  await expect(burst).toHaveCount(0)
  await change('danger-full-access')
  await page.clock.fastForward(1000)
  await expect(burst).toHaveCount(0)
  await change('workspace-write')
  await page.locator('[data-prts-rail-brand]').click()
  await page.locator('#prts-tab-easter-eggs').click()
  const toggle = page.locator('[data-prts-signal-settings]').getByRole('switch', { name: '完全权限信号干扰' })
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await change('danger-full-access')
  await page.clock.fastForward(1000)
  await expect(burst).toHaveCount(0)
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(page.locator('#prts-page-easter-eggs [data-prts-permission-signal="settings"]')).toHaveCount(1)
  await expect(burst).toHaveCSS('pointer-events', 'none')
  await page.clock.fastForward(450)
  await expect(burst).toHaveCount(0)
  await expect(page.locator('[data-prts-conversation-signal]')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => {
    const { nativeConfigForm, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    const { permissionSignal, signalMode } = nativeConfigForm.getSnapshot().value
    return [permissionSignal, signalMode, sessionFaces.permissions.getSnapshot().currentValue]
  })).toEqual([true, 'off', 'danger-full-access'])
})

test('a first draw starts at 500ms and a missed draw is not retried', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    const random = Math.random
    Math.random = () => window.signalRoll ?? random()
  })
  await mount(page, { signalMode: 'all', signalFrequency: 15, signalCooldown: 0 })
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  const layer = page.locator('[data-prts-conversation-signal]')
  await page.evaluate(() => {
    window.signalRoll = .1
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await page.clock.runFor(1000)
  expect(await layer.count()).toBe(0)
  await startRun(page)
  await page.clock.runFor(499)
  expect(await layer.count()).toBe(0)
  await page.clock.runFor(1)
  expect(await layer.count()).toBe(1)
  await page.evaluate(() => { window.signalRoll = .2 })
  await startRun(page)
  expect(await layer.count()).toBe(0)
  await page.clock.fastForward(60_000)
  await page.evaluate(() => {
    window.signalRoll = .1
    window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([['fixture-session', { running: true }]]))
  })
  await page.clock.runFor(1000)
  expect(await layer.count()).toBe(0)
})

for (const minutes of [0, 30]) test('a long turn can show one more gaze with minimum interval ' + minutes, async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    const random = Math.random
    Math.random = () => window.signalRoll ?? random()
  })
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: minutes })
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  await page.evaluate(() => {
    window.signalRoll = .5
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  const layer = page.locator('[data-prts-conversation-signal]')
  const lastShown = () => page.evaluate(() => Number(localStorage.getItem('dsh.ui.prts.lastSignal')))
  await startRun(page)
  await page.clock.runFor(500)
  expect(await layer.count()).toBe(1)
  const first = await lastShown()
  await page.clock.fastForward(9000)
  expect(await layer.count()).toBe(0)
  const interval = (minutes || 1) * 60_000 + 30_000
  await page.clock.fastForward(interval - 9001)
  expect(await layer.count()).toBe(0)
  expect(await lastShown()).toBe(first)
  await page.clock.runFor(1)
  expect(await layer.count()).toBe(1)
  expect(await lastShown()).toBe(first + interval)
  await page.clock.fastForward(9000)
  await page.clock.fastForward(interval * 2)
  expect(await layer.count()).toBe(0)
  expect(await lastShown()).toBe(first + interval)
})

test('every run with no interval fires on consecutive short runs without a forced draw', async ({ page }) => {
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  const layer = page.locator('[data-prts-conversation-signal]')
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startRun(page)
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
  expect(await page.evaluate(() => localStorage.getItem('dsh.ui.prts.lastSignalLine'))).toBe('好久不见。')
})

for (const [name, width, height, touch] of [
  ['phone width', 390, 844, false],
  ['landscape phone', 844, 390, true],
  ['disabled motion', 1280, 810, false],
  ['system reduced motion', 1280, 810, false],
]) test('skips playback and storage with ' + name, async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch,
    reducedMotion: name === 'system reduced motion' ? 'reduce' : 'no-preference' })
  try {
    await page.clock.install()
    await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0,
      motion: name === 'disabled motion' ? 'reduced' : 'system' })
    await page.evaluate(() => {
      const main = document.querySelector('[data-slot="conversation"]')
      main.dataset.conversationVariant = 'main'
      main.dataset.conversationSession = 'fixture-session'
    })
    await startRun(page)
    await page.clock.runFor(2000)
    await expect(page.locator('[data-prts-conversation-signal]')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('dsh.ui.prts.lastSignal'))).toBeNull()
  } finally {
    await page.close()
  }
})

test('changing to phone width or reduced motion removes an active scene and cancels the delay', async ({ page }) => {
  await page.clock.install()
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  const layer = page.locator('[data-prts-conversation-signal]')
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startRun(page)
  await expect(layer).toHaveCount(1)
  await page.setViewportSize({ width: 640, height: 880 })
  await expect(layer).toHaveCount(0)
  await page.setViewportSize({ width: 1200, height: 880 })
  await startRun(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.runFor(1500)
  await expect(layer).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('dsh.ui.prts.lastSignalLine'))).toBeNull()
})

test('long lines wrap in a narrow desktop conversation and signal loss cuts the gaze short', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 980, height: 740 })
  await page.addInitScript(() => {
    const random = Math.random
    Math.random = () => window.signalRoll ?? random()
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
  })
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  await page.evaluate(() => {
    window.signalRoll = .75
    const frame = document.querySelector('[data-prts-region="frame"]')
    frame.style.gridTemplateColumns = '0 360px 0'
    frame.setAttribute('data-sidebar-collapsed', '')
    document.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    document.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startRun(page)
  const layer = page.locator('[data-prts-conversation-signal]')
  const caption = layer.locator('[data-prts-signal-caption]')
  const seek = ms => layer.evaluate((node, ms) => {
    for (const animation of node.getAnimations({ subtree: true })) {
      animation.pause()
      animation.currentTime = ms
    }
  }, ms)
  await expect(caption).toHaveText('不过，我们总还是可以享受共事的时光，对吗？')
  await seek(5080)
  const scanning = await caption.evaluate(node => {
    const glyphs = [...node.querySelectorAll('[data-prts-code]')]
    const active = pseudo => glyphs.filter(g => Number(getComputedStyle(g, pseudo).opacity) > 0)
    return {
      cursorCount: active('::after').length,
      codeCount: active('::before').length,
      secondLine: active('::after')[0]?.offsetTop > glyphs[0].offsetTop,
    }
  })
  expect(scanning.cursorCount).toBe(1)
  expect(scanning.codeCount).toBeGreaterThan(0)
  expect(scanning.codeCount).toBeLessThanOrEqual(3)
  expect(scanning.secondLine).toBe(true)
  const initialBox = await caption.boundingBox()
  await seek(6400)
  await expect(caption).toHaveCSS('opacity', '1')
  expect(await caption.locator('[data-prts-stress]').allTextContents()).toEqual(['时', '光'])
  const box = await caption.boundingBox()
  expect(box).toEqual(initialBox)
  expect(box.height).toBeCloseTo(await caption.evaluate(node => parseFloat(getComputedStyle(node).lineHeight) * 2), 0)
  expect(box.x).toBeGreaterThan(0)
  const area = await layer.boundingBox()
  expect(box.x + box.width).toBeLessThan(area.x + area.width)
  expect(box.y + box.height).toBeLessThan((await page.locator('[data-composer-seat]').boundingBox()).y)
  await page.screenshot({ path: testInfo.outputPath('long-line.png') })
  const draft = page.locator('[data-composer-seat] textarea')
  await draft.evaluate(input => { input.style.height = '290px' })
  await expect.poll(async () => (await caption.boundingBox()).y).toBeLessThan(box.y - 80)
  const above = await caption.boundingBox()
  expect(above.y).toBeGreaterThan(0)
  expect(above.y + above.height).toBeLessThan((await layer.locator('[data-prts-eye-core]').boundingBox()).y)
  await draft.evaluate(input => { input.style.removeProperty('height') })
  await expect.poll(async () => (await caption.boundingBox()).y).toBeCloseTo(box.y, 0)
  await page.evaluate(() => {
    window.signalRoll = .01
    const { sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    sessionStatus.set(new Map())
    sessionStatus.set(new Map([['fixture-session', { running: true }]]))
  })
  await expect(caption).toHaveText('……暂时没办法借助PRTS来接入了。')
  await seek(6500)
  await expect(caption).toHaveCSS('opacity', '1')
  await seek(7200)
  await expect(layer.locator('[data-prts-signal-eye]')).not.toHaveCSS('clip-path', 'none')
  expect(await caption.evaluate(node => getComputedStyle(node, '::after').content)).toBe('none')
  await seek(7700)
  await expect(layer.locator('[data-prts-signal-eye]')).toHaveCSS('opacity', '0')
  await expect(caption).toHaveCSS('opacity', '0')
})

for (const [roll, dropAt] of [[.14, 3900], [.2, 5850], [.99999, 7500]]) test(
  `signal loss at ${dropAt}ms preserves the search or the fully decoded line through the first tear`, async ({ page }, testInfo) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.signalRolls?.shift() ?? random()
  })
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  await page.evaluate(roll => {
    window.signalRolls = [.25, .25, roll]
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  }, roll)
  await startRun(page)
  const layer = page.locator('[data-prts-signal-drop]')
  await expect(layer).toHaveCount(1)
  const caption = layer.locator('[data-prts-signal-caption]')
  if (dropAt < 4500) await expect(caption).toHaveCount(0)
  else await expect(caption).toHaveText('等我。你也要等我。')
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 200))
  const seek = ms => layer.evaluate((node, ms) => {
    for (const a of node.getAnimations({ subtree: true })) {
      a.pause()
      a.currentTime = ms
    }
    const aperture = node.querySelector('[data-prts-eye-opening]')
    const mask = node.querySelector('[data-prts-drop-mask]')
    const frame = getComputedStyle(node.querySelector('[data-prts-signal-frame]'))
    return {
      open: [105, 145, 170].every(y => aperture.isPointInFill(new DOMPoint(282, y))),
      gaze: getComputedStyle(node.querySelector('[data-prts-eye-iris]')).transform,
      pupil: mask.isPointInFill(new DOMPoint(282, 142)),
      corner: mask.isPointInFill(new DOMPoint(420, 110)),
      opacity: Number(frame.opacity),
      filter: frame.filter,
      clip: frame.clipPath,
      strength: Number(getComputedStyle(node, '::before').opacity),
    }
  }, ms)
  const before = await seek(dropAt - 500)
  expect(before.clip).toBe('none')
  if (dropAt >= 4500) {
    await expect(caption).toHaveCSS('opacity', '1')
    expect(await caption.locator('[data-prts-code]').evaluateAll(glyphs => glyphs.every(g =>
      getComputedStyle(g).color === getComputedStyle(g.parentElement).color
      && getComputedStyle(g, '::before').opacity === '0' && getComputedStyle(g).opacity === '1'
    ))).toBe(true)
  }
  const tear = await seek(dropAt + 20)
  expect(tear.clip).toContain('prts-drop-mask')
  expect(tear.filter).toContain('prts-signal-fringe')
  const clear = await seek(dropAt + 220)
  expect(clear).toMatchObject({ open: true, pupil: true, corner: true, opacity: 1, filter: 'none' })
  expect(clear.strength).toBeLessThan(tear.strength)
  const fragments = await seek(dropAt + 800)
  expect(fragments).toMatchObject({ open: true, pupil: true, corner: false })
  expect(fragments.opacity).toBeGreaterThan(0)
  expect(fragments.opacity).toBeLessThan(1)
  if (dropAt < 4500) {
    expect(fragments.gaze).toBe(tear.gaze)
    expect(await page.evaluate(() => localStorage.getItem('dsh.ui.prts.lastSignalLine'))).toBe('好久不见。')
  } else {
    await expect(caption.locator('[data-prts-code]').first()).toHaveCSS('opacity', '0')
  }
  await page.screenshot({ path: testInfo.outputPath('gaze-fragments.png') })
  expect((await seek(dropAt + 920)).opacity).toBe(0)
  await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([
    ['fixture-session', { running: true, pendingInteraction: { kind: 'approval' } }],
  ])))
  await expect(layer).toHaveCount(0)
})

for (const style of ['native', 'deck-chat']) for (const width of [960, 1440]) test(`single eye in ${style} at ${width} overlays chat, passes input through and stops on approval`, async ({ page }, testInfo) => {
  const requests = []
  page.on('request', request => {
    if (request.url().includes('/backgrounds/signals/')) requests.push(new URL(request.url()).pathname)
  })
  await page.setViewportSize({ width, height: 900 })
  await page.clock.install()
  await page.addInitScript(roll => {
    const random = Math.random
    Math.random = () => window.signalRoll ?? random()
    window.layoutRoll = roll
  }, width === 1440 ? (style === 'native' ? .85 : .95) : (style === 'native' ? .25 : .55))
  await mount(page, { conversationStyle: style, signalFrequency: 100, signalMode: style === 'native' ? 'full' : 'all' })
  const layer = page.locator('[data-prts-conversation-signal]')
  const emblem = page.locator('[data-prts-particle-layer]')
  const initialOpacity = await emblem.evaluate(node => getComputedStyle(node).opacity)
  expect(requests).toEqual([])
  await page.evaluate(style => {
    const main = document.querySelector('[data-slot="conversation"]')
    window.signalRoll = window.layoutRoll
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
  await startRun(page)
  await expect(layer).toHaveAttribute('data-prts-conversation-signal', 'gaze')
  // Seeking CSS animations doesn't pause the cleanup timer.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  await expect(layer).toHaveCSS('pointer-events', 'none')
  await expect(layer).toHaveAttribute('aria-hidden', 'true')
  const surface = await layer.evaluate(node => {
    // getAnimations omits finished effects without forwards fill. Retain
    // the short decode animations so we can seek back from the closing lid.
    node.signalAnimations = node.getAnimations({ subtree: true })
    for (const animation of node.signalAnimations) {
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
    for (const animation of node.signalAnimations) animation.currentTime = time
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
      glint: Number(getComputedStyle(node.querySelector('[data-prts-eye-glint]')).opacity),
      bloom: Number(getComputedStyle(node.querySelector('[data-prts-eye-bloom]')).opacity),
      bloomWidth: node.querySelector('[data-prts-eye-bloom]').getBoundingClientRect().width,
      pupilWidth: node.querySelector('[data-prts-eye-core]').getBoundingClientRect().width,
      diamondScale: new DOMMatrix(getComputedStyle(node.querySelector('[data-prts-eye-diamond]')).transform).a,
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
  const caption = layer.locator('[data-prts-signal-caption]')
  await expect(caption).toHaveText('好久不见。')
  await expect(caption).toHaveCSS('opacity', '0')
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
  expect(raised.glint).toBeGreaterThan(0)
  expect(raised.bloom).toBe(0)
  expect(open.diamondScale).toBeLessThan(1)
  const beat = await seek(4710)
  // A small beat in the outline, without a counter-motion in the pupil.
  expect(beat.diamondScale).toBeGreaterThan(1.02)
  expect(beat.diamondScale).toBeLessThan(1.05)
  expect(beat.pupilWidth).toBeCloseTo(open.pupilWidth, 2)
  const recognition = await seek(4800)
  const glyphs = caption.locator('[data-prts-code]')
  expect(recognition.glint).toBeGreaterThan(raised.glint)
  expect(recognition.bloom).toBeGreaterThan(.5)
  expect(await glyphs.evaluateAll(nodes =>
    parseFloat(getComputedStyle(nodes[0]).fontSize) / parseFloat(getComputedStyle(nodes[2]).fontSize)
  )).toBeGreaterThan(1.2)
  const vertical = width === 1440
  await expect(caption).toHaveCSS('writing-mode', vertical ? 'vertical-rl' : 'horizontal-tb')
  const ink = await caption.evaluate(node => getComputedStyle(node).color)
  // A full caption plate would expose the line's size on a wallpaper
  // before the remaining characters appear.
  await expect(caption).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  expect(await caption.evaluate(node => getComputedStyle(node, '::before').content)).toBe('none')
  await expect(glyphs.first()).not.toHaveCSS('text-shadow', 'none')
  const pending = await glyphs.last().boundingBox()
  const wallpaper = '[data-prts-signal-local] { background: repeating-linear-gradient(45deg, #cfbdaa 0 5px, #28364f 5px 10px); }'
  const sample = async style => sharp(await page.screenshot({ clip: pending, style: wallpaper + style })).raw().toBuffer()
  expect(await sample('')).toEqual(await sample('[data-prts-signal-caption] { visibility: hidden !important; }'))
  await expect(glyphs.first()).toHaveCSS('color', ink)
  await expect(glyphs.last()).toHaveCSS('color', 'rgba(0, 0, 0, 0)')
  expect(await glyphs.nth(2).evaluate(node => [
    getComputedStyle(node, '::before').content, getComputedStyle(node, '::after').opacity,
  ])).toEqual(['"1"', '1'])
  expect(recognition.eyeBreak).toBe('none')
  expect(recognition.distortion).not.toContain('prts-signal-shift')
  expect(recognition.irisX).toBe(open.irisX)
  expect(recognition.irisY).toBe(open.irisY)
  expect(recognition.diamondTipsVisible).toBe(true)
  expect(recognition.height).toBeGreaterThan(open.height + 8)
  const held = await seek(5100)
  await expect(caption).toHaveCSS('opacity', '1')
  expect(held.height).toBe(recognition.height)
  expect(held.irisX).toBe(recognition.irisX)
  // The reflection travels outwards as it fades along the lower iris.
  expect(held.diamondScale).toBeCloseTo(1)
  expect(held.bloom).toBeLessThan(recognition.bloom)
  const outline = await diamond.boundingBox()
  const lit = await diamond.evaluate(node => Number(getComputedStyle(node).opacity))
  expect(held.bloomWidth).toBeGreaterThan(recognition.bloomWidth)
  expect(held.pupilWidth).toBeCloseTo(open.pupilWidth, 2)
  const glance = await seek(5640)
  expect(glance.bloom).toBe(0)
  expect(await glyphs.evaluateAll((letters, ink) => letters.every(g =>
    getComputedStyle(g).color === ink && getComputedStyle(g, '::before').opacity === '0'
      && getComputedStyle(g, '::after').opacity === '0'), ink)).toBe(true)
  expect(Math.abs(glance.irisX - open.irisX)).toBeGreaterThan(0)
  expect(Math.abs(glance.irisX - open.irisX)).toBeLessThan(5)
  expect(await diamond.evaluate(node => Number(getComputedStyle(node).opacity))).toBeLessThan(lit)
  expect((await diamond.boundingBox()).width).toBeCloseTo(outline.width, 2)
  expect(glance.pupilWidth).toBeCloseTo(open.pupilWidth, 2)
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
  const textBox = await caption.boundingBox()
  const eyeBox = await layer.locator('[data-prts-signal-frame]').boundingBox()
  const left = style === 'native'
  const centerX = eyeBox.x + eyeBox.width / 2
  const centerY = eyeBox.y + eyeBox.height / 2
  expect(textBox.x + textBox.width / 2 < centerX).toBe(left)
  if (vertical) {
    expect(textBox.height).toBeGreaterThan(textBox.width)
    expect((await glyphs.last().boundingBox()).y).toBeGreaterThan((await glyphs.first().boundingBox()).y)
    expect(left ? centerX - textBox.x - textBox.width : textBox.x - centerX).toBeGreaterThan(eyeBox.width * .37)
  } else {
    expect(textBox.y + textBox.height / 2 < centerY).toBe(left)
  }
  await page.screenshot({ path: testInfo.outputPath('smile.png') })
  const lingering = await seek(7200)
  await expect(caption).toHaveCSS('opacity', '1')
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
  await seek(7850)
  const fragments = await glyphs.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).clipPath))
  expect(fragments[0]).toBe('none')
  expect(fragments[2]).not.toBe('none')
  expect((await seek(8150)).eyeBreak).toContain('prts-signal-tear')
  const farewell = await seek(8100)
  expect(await caption.boundingBox()).toEqual(textBox)
  expect(await caption.evaluate(node => getComputedStyle(node, '::after').content)).toBe('none')
  expect(await caption.evaluate(node => getComputedStyle(node).filter)).toContain('blur')
  expect(await glyphs.first().evaluate(node => getComputedStyle(node).clipPath)).not.toBe('none')
  expect(farewell.lowerY).toBeCloseTo(closed.lowerY)
  expect(farewell.lash).toBe(closed.lash)
  expect(farewell.tips).toBe(closed.tips)
  expect(farewell.height).toBeLessThanOrEqual(1)
  expect(farewell.visible).toBe(false)
  expect(farewell.opacity).toBe(1)
  expect(farewell.noise).toBe(0)
  await page.screenshot({ path: testInfo.outputPath('farewell.png') })
  const fading = await seek(8600)
  await expect(caption).toHaveCSS('opacity', '0')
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
