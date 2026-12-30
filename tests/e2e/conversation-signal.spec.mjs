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

// Compare the same rendered frame with only the local effect disabled.
// Track the live pupil so the trailing rows can switch sides on a turn.
function expectEdgeDamage(broken, clean, width, pose, side) {
  let centre = 0, edges = 0, opposite = 0
  for (let i = 0; i < broken.length; i += 3) {
    if ([0, 1, 2].every(c => Math.abs(broken[i + c] - clean[i + c]) <= 12)) continue
    const x = (i / 3 % width) * 640 / width
    const y = Math.floor(i / 3 / width) * 640 / width
    const dx = x - (276 + pose.irisX), dy = y - (145 + pose.irisY)
    if (Math.hypot(dx / 49, dy / 53) < 1) centre++
    else if (Math.sign(dx) !== side) opposite++
    else edges++
  }
  expect(centre).toBe(0)
  expect(opposite).toBeLessThan(edges * .05)
  expect(edges).toBeGreaterThan(broken.length / 3 * .003)
  expect(edges).toBeLessThan(broken.length / 3 * .06)
}

async function startRun(page) {
  await page.evaluate(() => {
    const { sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    sessionStatus.set(new Map())
    sessionStatus.set(new Map([['fixture-session', { running: true }]]))
  })
}

// The fixture already has a running session. Keep its repeat scheduler from
// consuming the scripted scene and drop-time draws before the test turn starts.
const singleScene = { signalMode: 'all', signalFrequency: 100, signalCooldown: 0, signalMeanMinutes: 0 }

// Freeze the cleanup timer before the first SVG paint. On slower renderers
// taking the clock snapshot after mount races the next rendering tick.
async function startSeekableRun(page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  await startRun(page)
  await page.clock.fastForward(500)
}

// Sample the actual shadow after each scene has retimed its animations.
// The closed lid should cast a faint horizontal shadow, even on a long line.
async function expectOpeningShadow(layer, seek) {
  const frame = layer.locator('[data-prts-signal-frame]')
  const sample = async ms => {
    await seek(ms)
    return frame.evaluate(node => {
      const style = getComputedStyle(node, '::before')
      const { a, b, c, d } = new DOMMatrix(style.transform)
      return { width: Math.hypot(a, b), height: Math.hypot(c, d), opacity: Number(style.opacity) }
    })
  }
  const closed = await sample(1000)
  const open = await sample(2450)
  expect(closed.width).toBeGreaterThan(open.width)
  expect(closed.height).toBeLessThan(open.height * .6)
  expect(closed.opacity).toBeGreaterThan(0)
  expect(closed.opacity).toBeLessThan(.5)
  expect(open.height).toBeCloseTo(1)
  expect(open.opacity).toBe(1)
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
  const mean = panel.getByRole('combobox', { name: '持续出现频率' })
  await expect(mean).toHaveText('偶尔')
  await expect(panel.locator('#prts-signalMeanMinutes-note')).toContainText('平均等待 30 分钟')
  const cooldown = panel.getByRole('combobox', { name: '最短间隔' })
  await expect(mode).toHaveText('仅完全权限')
  await expect(cooldown).toHaveText('30 分钟')
  await expect(panel.getByText(/预览|彩蛋/)).toHaveCount(0)
  const slider = panel.getByRole('slider', { name: '初始出现概率' })
  await expect(slider).toHaveValue('15')
  await mode.click()
  await expect(page.getByRole('option')).toHaveText(['关闭', '仅完全权限', '所有权限'])
  await page.getByRole('option', { name: '关闭', exact: true }).click()
  await expect(mode).toHaveText('关闭')
  await expect(panel.getByRole('combobox', { name: '完全权限信号干扰' })).toHaveText('标准')
  await expect(mean).toBeHidden()
  await expect(panel.getByText(/确认切换至完全权限/)).toContainText('0.25 秒')
  await expect(slider).toBeHidden()
  await expect(cooldown).toBeHidden()
  await mode.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(mode).toHaveText('所有权限')
  await mean.click()
  await expect(page.getByRole('option')).toHaveText(['关闭', '稀有', '偶尔', '频繁'])
  await page.getByRole('option', { name: '关闭', exact: true }).click()
  await expect(panel.locator('#prts-signalMeanMinutes-note')).toContainText('仅在每轮任务开始时')
  await mean.click()
  await page.getByRole('option', { name: '频繁' }).click()
  await expect(panel.locator('#prts-signalMeanMinutes-note')).toContainText('平均等待 15 分钟')
  await slider.scrollIntoViewIfNeeded()
  const bounds = await slider.boundingBox()
  const nextRow = await mean.boundingBox()
  await page.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  expect(await mean.boundingBox()).toEqual(nextRow)
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'false')
  expect(await mean.boundingBox()).toEqual(nextRow)
  await page.mouse.up()
  await expect(panel.locator('#prts-signal-note')).toContainText('0.5 秒')
  await expect(panel.locator('#prts-signal-note')).toContainText('第 5 秒')
  await slider.fill('62')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '63%')
  await expect(panel.locator('output')).toHaveText('63%')
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.signalFrequency)).toBe(63)
  await button('每次').click()
  await expect(slider).toHaveValue('100')
  await expect(button('每次')).toHaveAttribute('aria-pressed', 'true')
  await expect(cooldown).toHaveText('30 分钟')
  await expect(panel.locator('#prts-signalCooldown-note')).toContainText('不限')
  await expect(panel.locator('#prts-signalCooldown-note')).toContainText('30 分钟内所有会话')
  await cooldown.click()
  await expect(page.getByRole('option')).toHaveText(['不限', '1 分钟', '5 分钟', '10 分钟', '15 分钟', '30 分钟', '60 分钟'])
  await page.keyboard.press('Escape')
  await expect(cooldown).toHaveText('30 分钟')
  await cooldown.click()
  await page.getByRole('option', { name: '不限' }).click()
  await expect(cooldown).toHaveText('不限')
  await expect(panel.locator('#prts-signalCooldown-note')).toContainText('不设冷却时间')
  await expect.poll(() => page.evaluate(() => {
    const { nativeConfigForm, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    const { signalMode, signalCooldown, signalFrequency, signalMeanMinutes } = nativeConfigForm.getSnapshot().value
    return [signalMode, signalCooldown, signalFrequency, signalMeanMinutes, sessionFaces.permissions.getSnapshot().currentValue]
  })).toEqual(['all', 0, 100, 15, 'workspace-write'])
  await expect(panel.locator('#prts-signal-note')).toContainText('每轮开始')
  await panel.screenshot({ path: test.info().outputPath('signal-controls.png') })
  expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
})

test('saving a signal probability keeps live text and unrelated settings in place', async ({ page }) => {
  await mount(page, { signalMode: 'all', signalFrequency: 38, signalCooldown: 0 })
  await page.locator('[data-prts-rail-brand]').click()
  await page.getByRole('tab', { name: '异常信号' }).click()
  const slider = page.getByRole('slider', { name: '初始出现概率' })
  const status = page.locator('[data-prts-persistence-status]')
  const revision = () => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().revision)
  const before = await revision()
  const changes = await page.evaluateHandle(() => {
    const mutations = []
    const observer = new MutationObserver(records => {
      for (const record of records) mutations.push(record.attributeName || record.type)
    })
    for (const node of document.querySelectorAll('[data-prts-settings-section][hidden]')) {
      observer.observe(node, { attributes: true, childList: true, subtree: true })
    }
    // Replacing either text node or removing the status from layout invalidates
    // the viewport behind the modal in Chromium.
    observer.observe(document.querySelector('[data-prts-signal-frequency]'), { childList: true })
    observer.observe(document.querySelector('[data-prts-persistence-status]'), { childList: true, attributeFilter: ['hidden'] })
    return mutations
  })
  const { x, y, width, height } = await slider.boundingBox()
  await page.mouse.move(x + width * .38, y + height / 2)
  await page.mouse.down()
  for (const fraction of [.65, .42, .58]) await page.mouse.move(x + width * fraction, y + height / 2, { steps: 3 })
  const value = Number(await slider.inputValue())
  expect(value).not.toBe(38)
  expect(await revision()).toBe(before)
  await expect(status).toBeHidden()
  await page.mouse.up()
  await expect(status).toBeVisible()
  await expect(status).toHaveText('已保存')
  await expect(status).toBeHidden()
  expect(await revision()).toBe(before + 1)
  expect(await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.signalFrequency)).toBe(value)
  expect(await changes.jsonValue()).toEqual([])
  await expect(page.locator('[data-prts-permission-signal]')).toHaveCount(0)
})

test('full access and the settings preview distort the viewport without taking focus', async ({ page }) => {
  test.setTimeout(45_000)
  await page.clock.install()
  await mount(page, { signalMode: 'off' })
  // The simulated clock only controls JS. Keep the short CSS echoes
  // seekable even when the first GPU frame takes longer than the burst.
  await page.addStyleTag({ content: '[data-prts-permission-signal] > div { animation-play-state: paused !important }' })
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
  const draft = page.locator('[data-composer-seat] textarea')
  await draft.fill('draft')
  await draft.press('End')
  await change('danger-full-access')
  await page.clock.runFor(249)
  expect(await burst.count()).toBe(0)
  await page.clock.runFor(1)
  await expect(burst).toHaveAttribute('data-prts-permission-signal', 'conversation')
  await expect(burst).toHaveCSS('pointer-events', 'none')
  const area = burst.locator('div')
  const viewport = { x: 0, y: 0, ...page.viewportSize() }
  expect(await area.boundingBox()).toEqual(viewport)
  const frames = await area.evaluate(node => {
    node.burstAnimations = node.getAnimations()
    for (const a of node.burstAnimations) a.pause()
    const frames = []
    for (let ms = 0; ms < 2350; ms += 10) {
      for (const a of node.burstAnimations) a.currentTime = ms
      const style = getComputedStyle(node)
      frames.push({ ms, opacity: Number(style.opacity), filter: style.backdropFilter, noise: style.backgroundImage !== 'none' })
    }
    return frames
  })
  await area.evaluate(node => { for (const a of node.burstAnimations) a.currentTime = 70 })
  await expect(draft).toBeFocused()
  await page.keyboard.type('test')
  await expect(draft).toHaveValue('drafttest')
  for (const { ms, opacity, filter, noise } of frames) {
    const firstEcho = ms >= 1050 && ms < 1145
    const lastEcho = ms >= 2130 && ms < 2205
    if (ms < 184 || (ms >= 227 && ms < 360) || firstEcho || lastEcho) {
      expect(opacity, 'interference at ' + ms + 'ms').toBeGreaterThan(0)
      expect(noise).toBe(true)
      if (firstEcho || lastEcho) expect(opacity).toBeLessThanOrEqual(firstEcho ? .32 : .23)
    } else {
      expect({ opacity, filter, noise }).toEqual({ opacity: 0, filter: 'none', noise: false })
    }
  }
  for (const [ms, kind] of [[0, 'shift'], [70, 'tear'], [140, 'blocks'], [240, 'tear'], [290, 'shift'], [1060, 'blocks'], [2140, 'shift']]) {
    expect(frames[ms / 10].filter).toContain('prts-access-conversation-' + kind)
  }
  const clip = await area.boundingBox()
  const pixelsAt = async (ms, background, hideNoise = false) => {
    await area.evaluate((node, ms) => {
      for (const a of node.burstAnimations) a.currentTime = ms
    }, ms)
    const style = `body::after { content: ""; position: fixed; inset: 0; z-index: 2147483647;
        background: ${background} !important; pointer-events: none; }
      ${hideNoise ? '[data-prts-permission-signal] > div { background: none !important; }' : ''}`
    return sharp(await page.screenshot({ clip, style })).raw().toBuffer()
  }
  // Remove the painted noise and sample two vertical lines. Its three
  // channel centres must actually move apart in both directions. An empty
  // feImage or a uniform translation of the whole layer cannot pass.
  const probe = 'linear-gradient(90deg, #111 9%, white 9% 11%, #111 11% 49%, white 49% 51%, #111 51%)'
  const peak = await pixelsAt(70, probe, true)
  const width = Math.round(clip.width)
  const rows = { left: 0, right: 0, clear: 0, split: 0, sidebar: 0, header: 0, composer: 0 }
  for (let y = 0; y < Math.floor(clip.height); y++) {
    const centers = [0, 1, 2].map(c => {
      let sum = 0, count = 0
      for (let x = Math.floor(width * .4); x < width * .6; x++) {
        if (peak[(y * width + x) * 3 + c] > 150) { sum += x; count++ }
      }
      return sum / count - width / 2
    })
    if (peak[(y * width + Math.round(width * .1)) * 3 + 1] < 100) rows.sidebar++
    if (Math.abs(centers[1]) > 10 && y < clip.height * .04) rows.header++
    if (Math.abs(centers[1]) > 10 && y > clip.height * .91) rows.composer++
    if (centers[1] < -10) rows.left++
    if (centers[1] > 10) rows.right++
    if (centers.every(x => Math.abs(x) < 2)) rows.clear++
    if (Math.abs(centers[0] - centers[2]) > 3) rows.split++
  }
  expect(rows.sidebar).toBeGreaterThan(80)
  expect(rows.header).toBeGreaterThan(8)
  expect(rows.composer).toBeGreaterThan(10)
  expect(rows.left).toBeGreaterThan(20)
  expect(rows.right).toBeGreaterThan(20)
  expect(rows.clear).toBeGreaterThan(clip.height * .4)
  expect(rows.split).toBeGreaterThan(40)
  // A solid wallpaper has no edges to displace. Both echoes and the
  // main tear must retain visible, sparse interference in either palette.
  for (const [scheme, background] of [['light', '#f0f3f5'], ['dark', '#1b1f25']]) {
    await page.evaluate(value => window.__PRTS_FIXTURE_RUNTIME__.theme.setTheme(value), scheme)
    const clear = await pixelsAt(400, background)
    for (const ms of [70, 1060, 2140]) {
      const pixels = await pixelsAt(ms, background)
      let cyan = 0, red = 0
      for (let i = 0; i < pixels.length; i += 3) {
        const tint = (pixels[i + 2] - clear[i + 2]) - (pixels[i] - clear[i])
        if (tint > 12) cyan++
        if (tint < -12) red++
      }
      expect(cyan).toBeGreaterThan(100)
      expect(red).toBeGreaterThan(100)
      expect((cyan + red) * 3 / pixels.length).toBeLessThan(.07)
    }
  }
  await page.clock.fastForward(2350)
  await expect(burst).toHaveCount(0)
  await change('danger-full-access')
  await page.clock.fastForward(1000)
  await expect(burst).toHaveCount(0)
  await change('workspace-write')
  await page.locator('[data-prts-rail-brand]').click()
  await page.locator('#prts-tab-easter-eggs').click()
  const toggle = page.locator('[data-prts-signal-settings]').getByRole('combobox', { name: '完全权限信号干扰' })
  await expect(toggle).toHaveText('标准')
  await toggle.click()
  await expect(page.getByRole('option')).toHaveText(['关闭', '轻微', '标准'])
  await page.getByRole('option', { name: '关闭', exact: true }).click()
  await expect(toggle).toHaveText('关闭')
  await change('danger-full-access')
  await page.clock.fastForward(1000)
  await expect(burst).toHaveCount(0)
  await toggle.click()
  await page.getByRole('option', { name: '轻微', exact: true }).click()
  await expect(toggle).toHaveText('轻微')
  await expect(burst).toHaveAttribute('data-prts-permission-light', '')
  await expect(area).toHaveCSS('animation-name', 'prts-access-slip')
  await expect(burst.locator('filter')).toHaveCount(1)
  await page.clock.fastForward(220)
  await expect(burst).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.permissionSignalLight)).toBe(true)
  await toggle.click()
  await page.getByRole('option', { name: '标准', exact: true }).click()
  await expect(toggle).toHaveText('标准')
  await expect(page.locator('#prts-page-easter-eggs [data-prts-permission-signal="settings"]')).toHaveCount(1)
  await expect(burst).toHaveCSS('pointer-events', 'none')
  const preview = await burst.locator('div').evaluate(node => {
    const animations = node.getAnimations()
    for (const a of animations) { a.pause(); a.currentTime = 70 }
    return [animations.length, getComputedStyle(node).backdropFilter]
  })
  expect(await area.boundingBox()).toEqual(viewport)
  await expect(toggle).toBeFocused()
  await expect(burst).toHaveAttribute('popover', 'manual')
  expect(await burst.evaluate(node => node.matches(':popover-open'))).toBe(true)
  expect(preview[0]).toBe(1)
  expect(preview[1]).toContain('prts-access-settings-tear')
  await page.clock.fastForward(450)
  await expect(burst).toHaveCount(0)
  await expect(page.locator('[data-prts-conversation-signal]')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => {
    const { nativeConfigForm, sessionFaces } = window.__PRTS_FIXTURE_RUNTIME__
    const { permissionSignal, permissionSignalLight, signalMode } = nativeConfigForm.getSnapshot().value
    return [permissionSignal, permissionSignalLight, signalMode, sessionFaces.permissions.getSnapshot().currentValue]
  })).toEqual([true, false, 'off', 'danger-full-access'])
})

test('a first draw starts at 500ms and an initial miss still gets a random arrival', async ({ page }) => {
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
  await page.clock.fastForward(Math.round(-Math.log(.8) * 1_800_000) - 61_000)
  expect(await layer.count()).toBe(1)
})

test('a delayed opening survives a short approval and waits for the last dialog to close', async ({ page }) => {
  await page.clock.install()
  await mount(page, { ...singleScene, signalMeanMinutes: 15 })
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500))
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  const layer = page.locator('[data-prts-conversation-signal]')
  const approve = pending => page.evaluate(pending => {
    const pendingInteraction = pending ? { kind: 'approval' } : undefined
    window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([['fixture-session', { running: true, pendingInteraction }]]))
  }, pending)
  await startRun(page)
  await page.clock.fastForward(1100)
  expect(await layer.count()).toBe(1)
  await startRun(page)
  await page.clock.runFor(100)
  await approve(true)
  await page.clock.runFor(100)
  await approve(false)
  await page.clock.runFor(299)
  expect(await layer.count()).toBe(0)
  await page.clock.runFor(1)
  expect(await layer.count()).toBe(1)

  await startRun(page)
  await page.evaluate(() => {
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.id = 'approval-modal'
    dialog.showModal()
    document.body.insertAdjacentHTML('beforeend', '<div id="second-modal" aria-modal="true"></div>')
  })
  await page.clock.fastForward(1800)
  expect(await layer.count()).toBe(0)
  await page.evaluate(() => document.querySelector('#approval-modal').close())
  expect(await layer.count()).toBe(0)
  await page.clock.runFor(600)
  await page.evaluate(() => document.querySelector('#second-modal').setAttribute('aria-hidden', 'true'))
  expect(await layer.count()).toBe(1)
})

for (const minutes of [0, 30]) test('a long turn keeps showing gazes with minimum interval ' + minutes, async ({ page }) => {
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
  const interval = minutes * 60_000 + Math.round(Math.LN2 * 1_800_000)
  await page.clock.fastForward(interval - 9001)
  expect(await layer.count()).toBe(0)
  expect(await lastShown()).toBe(first)
  await page.clock.runFor(1)
  expect(await layer.count()).toBe(1)
  expect(await lastShown()).toBe(first + interval)
  await page.clock.fastForward(9000)
  await page.clock.fastForward(interval - 9000)
  expect(await layer.count()).toBe(1)
  expect(await lastShown()).toBe(first + interval * 2)
})

test('100% starts once per live turn in the same chat even without an idle status', async ({ page }) => {
  await page.clock.install()
  await mount(page, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startRun(page)
  const layer = page.locator('[data-prts-conversation-signal]')
  const publish = (type, turn, kind = 'append') => page.evaluate(({ type, turn, kind }) => {
    const { sessionEvents } = window.__PRTS_FIXTURE_RUNTIME__
    sessionEvents.set({
      revision: sessionEvents.getSnapshot().revision + 1,
      change: { kind, entries: [{ type: 'event', event: { type, data: { turn } } }] },
      get entries() { throw new Error('Signal playback must not read history') },
    })
  }, { type, turn, kind })
  for (let turn = 1; turn <= 4; turn++) {
    await publish('turn/start', turn)
    await page.clock.runFor(499)
    expect(await layer.count()).toBe(0)
    await page.clock.runFor(1)
    expect(await layer.count(), 'turn ' + turn).toBe(1)
    await publish('step/start', turn)
    await publish('turn/start', turn)
    await publish('turn/start', turn - 1, 'prepend')
    await page.clock.fastForward(10400)
    expect(await layer.count()).toBe(0)
    await publish('turn/end', turn)
    await page.clock.fastForward(1000)
  }
  await page.clock.fastForward(120_000)
  expect(await layer.count()).toBe(0)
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

async function expectCaptionBelow(layer) {
  const caption = layer.locator('[data-prts-signal-caption]')
  await expect(caption).toHaveCSS('writing-mode', 'horizontal-tb')
  const text = await caption.boundingBox()
  const eye = await layer.locator('[data-prts-signal-frame]').boundingBox()
  expect(Math.abs(text.x + text.width / 2 - eye.x - eye.width / 2)).toBeLessThan(1)
  expect(text.y).toBeCloseTo(eye.y + eye.height / 2 + eye.width * .18, 0)
}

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
  const decoded = () => caption.locator('[data-prts-code]').evaluateAll(glyphs =>
    glyphs.filter(g => getComputedStyle(g).color === getComputedStyle(g.parentElement).color).map(g => g.textContent).join(''))
  const accent = caption.locator('[data-prts-stress]').first()
  await seek(4880)
  await expect(accent).toHaveCSS('-webkit-text-stroke-color', 'rgba(0, 0, 0, 0)')
  expect(await accent.evaluate(g => getComputedStyle(g, '::before').webkitTextStrokeWidth)).toBe('0px')
  await seek(4920)
  const fragment = await accent.evaluate(g => ({
    ink: getComputedStyle(g).color,
    clip: getComputedStyle(g).clipPath,
    symbol: getComputedStyle(g, '::before').opacity,
    cursor: getComputedStyle(g, '::after').opacity,
    stroke: getComputedStyle(g).webkitTextStrokeColor,
  }))
  expect(fragment).toMatchObject({
    ink: await accent.evaluate(g => getComputedStyle(g, '::before').color),
    clip: expect.stringMatching(/^polygon/), symbol: '0', cursor: '0', stroke: 'rgba(0, 0, 0, 0)',
  })
  await seek(5000)
  await expect(accent).toHaveCSS('clip-path', 'none')
  expect(await decoded()).toBe('不过，我')
  await seek(5500)
  const stroke = await accent.evaluate(g => {
    const style = getComputedStyle(g)
    return { ratio: parseFloat(style.webkitTextStrokeWidth) / parseFloat(style.fontSize),
      matches: style.webkitTextStrokeColor === style.color }
  })
  expect(stroke.ratio).toBeCloseTo(.012, 5)
  expect(stroke.matches).toBe(true)
  await expect(caption.locator('[data-prts-code]').first()).toHaveCSS('-webkit-text-stroke-width', '0px')
  expect(await decoded()).toBe('不过，我们总还是可以')
  await seek(5650)
  expect(await decoded()).toBe('不过，我们总还是可以')
  await seek(5900)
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
  await seek(6650)
  expect(await decoded()).toBe('不过，我们总还是可以享受共事的时光，对吗')
  await seek(6661)
  expect(await decoded()).toBe('不过，我们总还是可以享受共事的时光，对吗？')
  await seek(8659)
  await expect(caption).toHaveCSS('opacity', '1')
  await expect(caption.locator('[data-prts-code]').first()).toHaveCSS('opacity', '1')
  await seek(7050)
  expect(await caption.locator('[data-prts-stress]').allTextContents()).toEqual([...'我们共事'])
  const box = await caption.boundingBox()
  await expectCaptionBelow(layer)
  expect(box).toEqual(initialBox)
  expect(box.height).toBeCloseTo(await caption.evaluate(node => parseFloat(getComputedStyle(node).lineHeight) * 2), 0)
  expect(box.x).toBeGreaterThan(0)
  const area = await layer.boundingBox()
  expect(box.x + box.width).toBeLessThan(area.x + area.width)
  expect(box.y + box.height).toBeLessThan((await page.locator('[data-composer-seat]').boundingBox()).y)
  await page.screenshot({ path: testInfo.outputPath('long-line.png') })
  const draft = page.locator('[data-composer-seat] textarea')
  await draft.evaluate(input => { input.style.height = '290px' })
  const composerTop = (await page.locator('[data-composer-seat]').boundingBox()).y
  await expect.poll(async () => (await caption.boundingBox()).y + box.height).toBeLessThan(composerTop)
  await expectCaptionBelow(layer)
  await page.screenshot({ path: testInfo.outputPath('long-line-raised.png') })
  await draft.evaluate(input => { input.style.removeProperty('height') })
  await expect.poll(async () => (await caption.boundingBox()).y).toBeCloseTo(box.y, 0)
  await expectCaptionBelow(layer)
  await page.evaluate(() => {
    window.signalRoll = .01
    const { sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    sessionStatus.set(new Map())
    sessionStatus.set(new Map([['fixture-session', { running: true }]]))
  })
  await expect(caption).toHaveText('……暂时没办法借助PRTS来接入了。')
  await expectOpeningShadow(layer, seek)
  await seek(6500)
  await expect(caption).toHaveCSS('opacity', '1')
  await expectCaptionBelow(layer)
  await seek(8319)
  await expect(caption).toHaveCSS('opacity', '1')
  expect(await decoded()).toBe('……暂时没办法借助PRTS来接入了。')
  await seek(8590)
  await expect(layer.locator('[data-prts-eye-feed]')).toHaveCSS('clip-path', /prts-loss-3/)
  await expect(layer.locator('[data-prts-eye-drift]')).toHaveCSS('filter', 'none')
  await expect(layer.locator('[data-prts-eye-drift]')).toHaveCSS('clip-path', 'none')
  expect(await caption.evaluate(node => getComputedStyle(node, '::after').content)).toBe('none')
  await seek(9090)
  await expect(layer.locator('[data-prts-signal-eye]')).toHaveCSS('opacity', '0')
  await expect(layer.locator('[data-prts-signal-scan]')).toHaveCSS('opacity', '0')
  expect(await layer.locator('[data-prts-signal-frame]').evaluate(frame =>
    ['::before', '::after'].map(pseudo => getComputedStyle(frame, pseudo).opacity))).toEqual(['0', '0'])
  await expect(caption).toHaveCSS('opacity', '0')
})

test('a torn row displaces the live transcript at eye height and follows a resize', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 840 })
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.signalRolls?.shift() ?? (window.signalRolls ? .42 : random())
  })
  await mount(page, singleScene)
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
    document.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    document.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    const fill = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(4) : fill(a)
    window.signalRolls = [.65, .25]
  })
  await startSeekableRun(page)
  const layer = page.locator('[data-prts-conversation-signal]')
  await expect(layer.locator('[data-prts-signal-row]')).toHaveCount(2)
  await layer.evaluate(node => {
    node.signalAnimations = [...new Set([...document.getAnimations(), ...node.getAnimations({ subtree: true })])]
    for (const a of node.signalAnimations) a.pause()
  })
  const seek = ms => layer.evaluate((node, ms) => {
    for (const a of node.signalAnimations) a.currentTime = ms
    const row = node.querySelector('[data-prts-signal-row]')
    const frame = node.querySelector('[data-prts-signal-frame]').getBoundingClientRect()
    const r = row.getBoundingClientRect()
    const bounds = node.querySelector('[data-prts-signal-local]').getBoundingClientRect()
    return {
      filter: getComputedStyle(row).backdropFilter,
      gap: getComputedStyle(node.querySelector('[data-prts-eye-drift]')).clipPath,
      y: (r.top - frame.top) * 640 / frame.width, height: r.height * 640 / frame.width,
      left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      centre: frame.left + frame.width / 2, width: frame.width, bounds: bounds.toJSON(),
    }
  }, ms)
  const right = await seek(2300)
  expect(right.left).toBeGreaterThan(right.centre)
  expect(right.gap).toContain('gap-right')
  expect(right.filter).toContain('prts-pull-10')
  const left = await seek(5170)
  expect(left.right).toBeLessThan(left.centre)
  expect(left.gap).toContain('gap-left')
  expect(left.filter).toContain('prts-pull--10')
  expect((await seek(4500)).filter).toBe('none')
  const tear = await seek(5450)
  expect(tear.filter).toContain('prts-pull--23')
  expect(tear.y).toBeCloseTo(139, 0)
  expect(tear.height).toBeCloseTo(6, 0)
  expect(tear.left).toBe(tear.bounds.left)
  expect(tear.right).toBe(tear.bounds.right)

  // The sidebar's animated WebP runs outside document.getAnimations().
  // Use its static ring so only the torn rows change between the samples.
  await page.addStyleTag({ content: `
  [data-prts-running-orbit] { display: none !important; }
  [data-prts-running-marker] circle { display: block !important; }
  [data-prts-region="operation"]::after {
    content:""; position:absolute; inset:0; z-index:98; pointer-events:none;
    background:repeating-linear-gradient(90deg,#142339 0 35px,#8c9bac 35px 39px);
  }` })
  // Screenshot styles also reach the animated rows inside the shadow root.
  const sample = async style => sharp(await page.screenshot({
    style: '[data-prts-signal-row] { background-image:none !important; }' + style,
  })).removeAlpha().raw().toBuffer()
  const broken = await sample('')
  const clear = await sample('[data-prts-signal-row] { visibility:hidden !important; }')
  let before = 0, after = 0, outside = 0
  for (let i = 0; i < broken.length; i += 3) {
    if (Math.abs(broken[i] - clear[i]) < 16) continue
    const x = i / 3 % 1200, y = Math.floor(i / 3600)
    const b = tear.bounds
    if (x < b.left || x >= b.right || y < b.top || y >= b.bottom) outside++
    if (y < Math.floor(tear.top) || y >= tear.bottom) continue
    if (x < tear.centre - tear.width / 2) before++
    if (x > tear.centre + tear.width / 2) after++
  }
  expect(outside).toBe(0)
  expect(before).toBeGreaterThan(40)
  expect(after).toBeGreaterThan(40)
  await page.setViewportSize({ width: 960, height: 620 })
  const resized = await seek(5450)
  expect(resized.width).toBeLessThan(tear.width)
  expect(resized.y).toBeCloseTo(139, 0)
  expect(resized.height).toBeCloseTo(6, 0)
  expect((await seek(5580)).filter).toContain('prts-signal-fringe')
  expect((await seek(5732)).filter).toBe('none')
})

test('relay strips match the original full transcript tear across a resize', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.relayRoll ?? random()
  })
  await mount(page, singleScene)
  await page.evaluate(() => {
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
    document.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    document.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    window.relayRoll = .4
  })
  await startSeekableRun(page)
  const layer = page.locator('[data-prts-signal-relay]')
  await layer.evaluate(node => {
    // Isolate the live backdrop against a line grid. The next test
    // checks the animated artwork and the centre of the iris separately.
    node.querySelector('[data-prts-signal-local]').style.opacity = '0'
    node.signalAnimations = node.getAnimations({ subtree: true })
    for (const animation of node.signalAnimations) animation.pause()
  })
  await page.addStyleTag({ content: `
    [data-prts-region="operation"]::after {
      content:""; position:absolute; inset:0; z-index:98; pointer-events:none;
      background:repeating-linear-gradient(90deg,#142339 0 35px,#8c9bac 35px 39px);
    }` })
  for (const [time, kind, opacity] of [[5400, 'shift', .48], [5470, 'tear', .66], [6240, 'blocks', .35]]) {
    if (time === 5470) await page.setViewportSize({ width: 960, height: 720 })
    await layer.evaluate((node, ms) => {
      for (const animation of node.signalAnimations) animation.currentTime = ms
    }, time)
    const bands = layer.locator('[data-prts-relay-bands]')
    await expect.poll(() => bands.evaluate(node =>
      node.firstElementChild.style.maskSize === '100% ' + node.clientHeight + 'px')).toBe(true)
    const clip = await bands.boundingBox()
    const capture = async style => sharp(await page.screenshot({ clip, style })).removeAlpha().raw().toBuffer()
    const actual = await capture('')
    const full = await capture(`
      [data-prts-relay-bands] { visibility:hidden !important; }
      [data-prts-signal-screen] {
        backdrop-filter:url(#prts-signal-${kind}) !important;
        mask-image:var(--prts-iris-mask) !important;
        opacity:${opacity} !important;
      }`)
    // Allow colour rounding and an occasional edge that lands exactly
    // between two scanlines. A shift of the entire map fails both checks.
    let changed = 0, error = 0
    for (let i = 0; i < full.length; i++) {
      const delta = Math.abs(full[i] - actual[i])
      if (delta > 3) changed++
      error += delta
    }
    expect(changed / full.length).toBeLessThan(.001)
    expect(error / full.length).toBeLessThan(.5)
  }
})

test('a relay erases only part of the foreground and restores it before the smile', async ({ page }, testInfo) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.signalRolls?.shift() ?? random()
  })
  await mount(page, singleScene)
  await page.evaluate(() => {
    window.signalRolls = [.4, .25]
    const main = document.querySelector('[data-slot="conversation"]')
    // Keep the eye inside the simulated transcript, above the composer.
    document.querySelector('[data-conversation-scroll]').style.height = 'calc(100vh - 60px)'
    document.querySelector('[data-composer-seat]').style.cssText = 'position:absolute;inset:auto 0 20px'
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startSeekableRun(page)
  const layer = page.locator('[data-prts-signal-relay]')
  await expect(layer).toHaveCount(1)
  const stencils = await layer.evaluate(node => ['slip', 'break'].map(kind => {
    const image = node.querySelector('#prts-edge-' + kind + ' feImage')
    const svg = decodeURIComponent(image.getAttribute('href').split(',')[1])
    const path = new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('path')
    // Measure the authored drawing before clipping it to the smaller image.
    image.ownerSVGElement.append(path)
    const box = path.getBBox()
    path.remove()
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(key => Number(image.getAttribute(key)))
    return {
      inside: box.width > 0 && box.height > 0 && x <= box.x && y <= box.y &&
        x + w >= box.x + box.width && y + h >= box.y + box.height,
      area: w * h,
    }
  }))
  for (const stencil of stencils) {
    expect(stencil.inside).toBe(true)
    expect(stencil.area).toBeLessThan(640 * 300 / 4)
  }
  await layer.evaluate(node => {
    node.signalAnimations = node.getAnimations({ subtree: true })
    for (const animation of node.signalAnimations) animation.pause()
  })
  const stripTiming = await layer.locator('[data-prts-relay-bands]').evaluate(node =>
    node.getAnimations({ subtree: true }).map(({ effect }) => {
      const { delay, duration, iterations, iterationStart } = effect.getTiming()
      const animatedOpacity = effect.getKeyframes().some(frame => 'opacity' in frame)
      return { delay, end: delay + duration * iterations, origin: delay - duration * iterationStart, animatedOpacity }
    }))
  expect(stripTiming.length).toBeGreaterThan(0)
  for (const strip of stripTiming) {
    expect(strip.animatedOpacity).toBe(false)
    expect(strip.origin).toBeCloseTo(0)
    expect(strip.delay).toBeGreaterThanOrEqual(4500)
    expect(strip.delay).toBeLessThan(5360)
    expect(strip.end).toBeGreaterThanOrEqual(6290)
    expect(strip.end).toBeLessThanOrEqual(7200)
  }
  const seek = time => layer.evaluate((node, time) => {
    for (const animation of node.signalAnimations) animation.currentTime = time
    const style = selector => getComputedStyle(node.querySelector(selector))
    const amiya = node.querySelector('[data-prts-amiya-iris] circle')
    const priestess = node.querySelector('#prts-iris-art circle')
    const path = style('[data-prts-eye-opening]').d.match(/-?[\d.]+/g).map(Number)
    // The upper and lower lids have the same number of cubic segments.
    const [x1, y1] = path
    const [x2, y2] = path.slice((path.length - 2) / 2)
    const opening = node.querySelector('[data-prts-eye-opening]')
    const toLid = opening.getScreenCTM().inverse()
    const centreOf = iris => new DOMPoint(iris.cx.baseVal.value, iris.cy.baseVal.value).matrixTransform(iris.getScreenCTM())
    const diameter = iris => 2 * iris.r.baseVal.value * toLid.multiply(iris.getScreenCTM()).a
    const centre = centreOf(amiya)
    const original = centreOf(priestess)
    const rearLid = node.querySelector('#prts-amiya-opening path')
    const visibleAt = fraction => rearLid.isPointInFill(new DOMPoint(centre.x,
      centre.y + fraction * amiya.r.baseVal.value * amiya.getScreenCTM().d).matrixTransform(toLid))
    return {
      corners: [x1, y1, x2, y2],
      rearHeight: rearLid.getBBox().height,
      rearSpan: rearLid.getBBox().width,
      amiyaDiameter: diameter(amiya),
      focus: new DOMMatrix(style('[data-prts-amiya-focus]').transform).e,
      pupilSize: new DOMMatrix(style('[data-prts-amiya-pupil]').transform).a,
      glint: Number(style('[data-prts-amiya-light]').opacity),

      priestessDiameter: diameter(priestess),
      irisVisible: [-.8, -.7, .87, .94].map(visibleAt),
      original: style('[data-prts-signal-eye]').clipPath,
      relay: style('[data-prts-amiya-eye]').visibility,
      lashes: Number(style('[data-prts-eye-lashes]').opacity),
      cornerInk: style('[data-prts-eye-corner]').fill,
      originalIris: Number(style('[data-prts-eye-iris]').opacity),
      foreground: style('[data-prts-priestess-eye]').clipPath,
      opening: style('[data-prts-eye-opening]').d,
      diamond: Number(style('[data-prts-eye-diamond]').opacity),
      screen: style('[data-prts-signal-screen]').backdropFilter,
      bands: Array.from(node.querySelectorAll('[data-prts-relay-bands] > div'), strip => {
        const { backdropFilter, maskImage, opacity } = getComputedStyle(strip)
        return { backdropFilter, maskImage, opacity, height: strip.offsetHeight }
      }).filter(band => band.backdropFilter !== 'none'),
      damage: style('[data-prts-eye-feed]').filter,
      drift: style('[data-prts-eye-drift]').filter,
      gap: style('[data-prts-eye-drift]').clipPath,
      incoming: style('[data-prts-amiya-eye]').clipPath,
      scan: Number(style('[data-prts-signal-scan]').opacity),
      light: getComputedStyle(node.querySelector('[data-prts-signal-frame]'), '::after').color,
      lower: style('[data-prts-eye-lower]').d,
      beat: new DOMMatrix(style('[data-prts-eye-diamond]').transform).a,
      offset: Math.hypot(centre.x - original.x, centre.y - original.y),
      filter: style('[data-prts-signal-frame]').filter,
      caption: Number(style('[data-prts-signal-caption]').opacity),
    }
  }, time)
  const clear = { original: 'none', relay: 'hidden', lashes: .94, originalIris: 1, foreground: 'none', filter: 'none', caption: 0 }
  expect(await seek(3550)).toMatchObject(clear)
  await expectOpeningShadow(layer, seek)
  expect(await seek(4050)).toMatchObject(clear)
  expect(await seek(4500)).toMatchObject(clear)
  const contact = await seek(4710)
  const span = pose => pose.corners[2] - pose.corners[0]
  const tilt = pose => Math.atan2(pose.corners[1] - pose.corners[3], span(pose)) * 180 / Math.PI
  expect(tilt(contact)).toBeCloseTo(5, 2)
  const rest = await seek(630)
  expect(tilt(rest)).toBeCloseTo(2.06, 2)
  expect((await seek(1380)).corners).toEqual(rest.corners)
  expect((await seek(8100)).corners).toEqual(rest.corners)
  // Follow the outer corner from rest to contact and back without lateral drift.
  for (const times of [[1530, 1660, 1800, 2100], [7800, 7560, 7350]]) {
    let previous = tilt(rest)
    for (const ms of times) {
      const pose = await seek(ms)
      expect(pose.corners[0]).toBe(contact.corners[0])
      expect(span(pose)).toBe(span(contact))
      expect(tilt(pose)).toBeGreaterThan(previous)
      expect(tilt(pose)).toBeLessThan(tilt(contact))
      previous = tilt(pose)
    }
  }
  for (const ms of [2430, 2520, 3550, 5300, 6370, 7000]) {
    expect((await seek(ms)).corners).toEqual(contact.corners)
  }
  expect(contact.relay).toBe('hidden')
  expect(contact.beat).toBeGreaterThan(1)
  const focused = { ...clear, caption: 1, lower: contact.lower, scan: 0, light: contact.light }
  expect(await seek(5300)).toMatchObject(focused)
  const entering = await seek(5470)
  expect(entering.beat).toBeCloseTo(1)
  expect(entering.foreground).toContain('prts-front-1')
  expect(entering.incoming).toContain('prts-back-1')
  const screen = layer.locator('[data-prts-signal-screen]')
  const transcript = await layer.locator('[data-prts-signal-local]').boundingBox()
  expect(await screen.boundingBox()).toEqual(transcript)
  expect(await layer.locator('[data-prts-relay-bands]').boundingBox()).toEqual(transcript)
  const expectCut = (pose, kind, opacity) => {
    expect(pose.screen).toBe('none')
    expect(pose.bands.length).toBeGreaterThan(0)
    expect(pose.bands.reduce((sum, band) => sum + band.height, 0)).toBeLessThan(transcript.height)
    for (const band of pose.bands) {
      expect(band.backdropFilter).toContain('prts-signal-' + kind + '-')
      expect(band.maskImage).toContain('radial-gradient')
      expect(Number(band.opacity)).toBe(opacity)
    }
  }
  expectCut(entering, 'tear', .66)
  for (const start of [5360, 6100]) {
    expect((await seek(start - 1)).bands).toEqual([])
    expectCut(await seek(start), 'shift', .48)
    expectCut(await seek(start + 53), 'shift', .48)
    expectCut(await seek(start + 54), 'tear', .66)
    expectCut(await seek(start + 123), 'tear', .66)
    expectCut(await seek(start + 124), 'blocks', .35)
    expect((await seek(start + 190)).bands).toEqual([])
  }
  expect(entering.damage).toContain('prts-edge-slip')
  expect(await layer.locator('#prts-signal-tear feDisplacementMap').count()).toBe(3)
  expect(entering.scan).toBeGreaterThan(0)
  const held = await seek(5660)
  expect((await seek(5910)).rearHeight).toBeCloseTo(held.rearHeight, 3)
  expect((await seek(5990)).rearHeight).toBeGreaterThan(held.rearHeight)
  expect(held).toMatchObject({ screen: 'none', original: 'none', damage: 'none', scan: 0 })
  expect(held.foreground).toContain('prts-front-3')
  expect(held.incoming).toContain('prts-back-3')
  expect(held.light).not.toBe(contact.light)
  expect(await seek(6090)).toMatchObject({ opening: held.opening, lower: held.lower,
    caption: 1, damage: 'none', scan: 0, light: held.light })
  const parting = await seek(6090)
  expect(parting.rearHeight - held.rearHeight).toBeGreaterThan(9)
  expect(parting.pupilSize).toBeGreaterThan(held.pupilSize)
  const turn = await seek(5650)
  const steady = await seek(5850)
  expect(turn.focus).toBeLessThan(-1)
  expect(turn.offset).toBeLessThan(2)
  expect(steady.focus).toBeCloseTo(0, 2)
  expect(steady.pupilSize).toBeLessThan(turn.pupilSize - .06)
  expect(steady.glint).toBeGreaterThan(turn.glint)
  for (const ms of [5360, 5460, 5580, 6100, 6250, 6360]) {
    expect((await seek(ms)).offset).toBeLessThan(.1)
  }
  const leaving = await seek(6235)
  expectCut(leaving, 'blocks', .35)
  expect(leaving.damage).toContain('prts-edge-break')
  expect(leaving.scan).toBeGreaterThan(0)
  // The rear lid has its own shape. The foreground does not morph into it.
  expect(held.rearSpan / span(contact)).toBeCloseTo(.91, 2)
  expect(held.rearHeight / held.rearSpan).toBeCloseTo(.39, 2)
  expect(held.amiyaDiameter / held.rearSpan).toBeCloseTo(.47, 2)
  expect(contact.priestessDiameter / span(contact)).toBeCloseTo(.43, 2)
  expect(Math.abs(contact.priestessDiameter - held.amiyaDiameter)).toBeLessThan(1)
  expect(held.irisVisible).toEqual([false, true, true, false])
  for (const pose of [entering, held, leaving]) {
    expect(pose).toMatchObject({ relay: 'visible', drift: 'none', gap: 'none', originalIris: 1, corners: contact.corners,
      lower: contact.lower, cornerInk: contact.cornerInk, lashes: contact.lashes, filter: 'none', caption: 1 })
    expect(pose.diamond).toBeGreaterThan(.8)
    expect(pose.offset).toBeLessThan(2)
  }
  const frame = layer.locator('[data-prts-signal-frame]')
  const clip = await frame.boundingBox()
  const capture = async style => sharp(await page.screenshot({ clip, style })).raw().toBuffer()
  // Check local damage separately, then verify that the transcript
  // tear also leaves the central diamond clear.
  const hideScreen = '[data-prts-signal-screen], [data-prts-relay-bands] { visibility: hidden !important; }'
  for (const [ms, activeSide] of [[5470, 'left'], [6235, 'right']]) {
    await seek(ms)
    const broken = await capture(hideScreen)
    const intact = await capture(hideScreen + '[data-prts-eye-feed] { filter: none !important; }')
    const edges = { left: 0, right: 0 }
    for (let i = 0; i < broken.length; i += 3) {
      const x = (i / 3 % Math.floor(clip.width)) / clip.width
      if (x > .32 && x < .61) continue
      if ([0, 1, 2].some(c => Math.abs(broken[i + c] - intact[i + c]) > 12)) {
        edges[x < .5 ? 'left' : 'right']++
      }
    }
    expect(edges[activeSide]).toBeGreaterThan(350)
    expect(edges[activeSide === 'left' ? 'right' : 'left']).toBeLessThan(50)
    const complete = await capture('')
    const pupil = { left: Math.round(clip.width * 256 / 640), top: Math.round(clip.width * 96 / 640),
      width: Math.round(clip.width * 80 / 640), height: Math.round(clip.width * 86 / 640) }
    const crop = data => sharp(data, { raw: { width: Math.floor(clip.width), height: Math.floor(clip.height), channels: 3 } })
      .extract(pupil).raw().toBuffer()
    // Compositing the two jagged clips can round edge pixels differently.
    const actual = await crop(complete), reference = await crop(broken)
    const error = actual.reduce((sum, value, i) => sum + Math.abs(value - reference[i]), 0)
    expect(error / actual.length).toBeLessThan(.5)
  }
  // At the widest break, compare the rendered iris to each intact source.
  // Allow for antialiasing along the cuts and subpixel changes in SVG rasterization.
  await seek(5870)
  const mixed = await capture('')
  const front = await capture('[data-prts-priestess-eye] { clip-path:none !important; } [data-prts-amiya-eye] { visibility:hidden !important; }')
  const back = await capture('[data-prts-amiya-eye] { clip-path:none !important; } [data-prts-priestess-eye] { visibility:hidden !important; }')
  const counts = { front: 0, back: 0, blended: 0 }
  for (let i = 0; i < mixed.length; i += 3) {
    const x = (i / 3 % Math.floor(clip.width)) * 640 / clip.width
    const y = Math.floor(i / 3 / Math.floor(clip.width)) * 640 / clip.width
    if (Math.hypot(x - 296, y - 139) > 83) continue
    const diff = (a, b) => Math.max(...[0, 1, 2].map(c => Math.abs(a[i + c] - b[i + c])))
    if (diff(front, back) < 24) continue
    if (diff(mixed, front) <= 12) counts.front++
    else if (diff(mixed, back) <= 12) counts.back++
    else counts.blended++
  }
  expect(counts.front).toBeGreaterThan(1000)
  expect(counts.back).toBeGreaterThan(3000)
  expect(counts.blended).toBeLessThan((counts.front + counts.back) * .08)
  await page.screenshot({ clip, path: testInfo.outputPath('partial-relay.png') })

  // Seek across every stage. The rear layer never appears without a cut,
  // and every cut preserves the left rim while exposing the lower right.
  const samples = await layer.evaluate(node => {
    const front = node.querySelector('[data-prts-priestess-eye]')
    const back = node.querySelector('[data-prts-amiya-eye]')
    const stages = []
    for (let ms = 5310; ms < 6410; ms += 20) {
      for (const a of node.signalAnimations) a.currentTime = ms
      const a = getComputedStyle(front), b = getComputedStyle(back)
      if (a.opacity !== '1' || b.opacity !== '1') throw new Error('Blended relay at ' + ms)
      if (ms < 5360 || ms >= 6360) {
        if (b.visibility !== 'hidden' || a.clipPath !== 'none') throw new Error('Stray relay at ' + ms)
        continue
      }
      const stage = a.clipPath.match(/#prts-front-(\d)/)?.[1]
      if (!stage || b.visibility !== 'visible' || !b.clipPath.includes('prts-back-' + stage)) {
        throw new Error('Mismatched cuts at ' + ms)
      }
      const cut = node.querySelector('#prts-back-' + stage + ' path')
      if (cut.isPointInFill(new DOMPoint(227, 135)) || !cut.isPointInFill(new DOMPoint(340, 161))) {
        throw new Error('Invalid exposure at ' + ms)
      }
      stages.push(stage)
    }
    return stages
  })
  expect(samples.length * 20).toBe(1000)
  expect(new Set(samples).size).toBe(5)
  expect(await seek(6370)).toMatchObject(focused)
  expect((await seek(6500)).damage).toBe('none')
  expect((await seek(6900)).lower).not.toBe(contact.lower)
  await expect(layer.locator('[data-prts-signal-caption]')).toHaveText('等我。你也要等我。')
  await seek(5950)
  await page.locator('[data-slot="conversation"]').evaluate(main => { main.dataset.conversationSession = 'other' })
  await expect(layer).toHaveCount(0)
  await expect(page.locator('[data-prts-amiya-eye]')).toHaveCount(0)
})

for (const [roll, dropAt, pick = .25] of [[.04, 2900], [.14, 3900], [.2, 7500], [.99999, 7900], [.2, 8660, .75]]) test(
  `signal loss at ${dropAt}ms preserves the search or the fully decoded line through the first tear`, async ({ page }, testInfo) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.signalRolls?.shift() ?? random()
  })
  await mount(page, singleScene)
  await page.evaluate(({ roll, pick }) => {
    window.signalRolls = [.25, pick, roll]
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  }, { roll, pick })
  await startSeekableRun(page)
  const layer = page.locator('[data-prts-signal-drop]')
  await expect(layer).toHaveCount(1)
  const caption = layer.locator('[data-prts-signal-caption]')
  if (dropAt < 4500) await expect(caption).toHaveCount(0)
  else await expect(caption).toHaveText(pick === .75 ? '不过，我们总还是可以享受共事的时光，对吗？' : '等我。你也要等我。')
  const seek = ms => layer.evaluate((node, ms) => {
    for (const a of node.getAnimations({ subtree: true })) {
      a.pause()
      a.currentTime = ms
    }
    const aperture = node.querySelector('[data-prts-eye-opening]')
    const feed = getComputedStyle(node.querySelector('[data-prts-eye-feed]'))
    const id = feed.clipPath.match(/#prts-loss-\d/)?.[0]
    const mask = id && node.querySelector(id + ' path')
    const visible = (x, y) => mask ? mask.isPointInFill(new DOMPoint(x, y)) : feed.clipPath === 'none'
    const frame = getComputedStyle(node.querySelector('[data-prts-signal-frame]'))
    return {
      open: [105, 145, 170].every(y => aperture.isPointInFill(new DOMPoint(282, y))),
      gaze: getComputedStyle(node.querySelector('[data-prts-eye-iris]')).transform,
      pupil: visible(282, 142),
      corner: visible(420, 110),
      lag: Number(getComputedStyle(node.querySelector('[data-prts-eye-lag]')).opacity),
      opacity: Number(frame.opacity),
      filter: feed.filter,
      drift: getComputedStyle(node.querySelector('[data-prts-eye-drift]')).filter,
      gap: getComputedStyle(node.querySelector('[data-prts-eye-drift]')).clipPath,
      chroma: getComputedStyle(node.querySelector('[data-prts-eye-chroma]')).filter,
      clip: feed.clipPath,
      scan: Number(getComputedStyle(node.querySelector('[data-prts-signal-scan]')).opacity),
      spill: Number(getComputedStyle(node.querySelector('[data-prts-signal-frame]'), '::after').opacity),
      strength: Number(getComputedStyle(node.querySelector('[data-prts-signal-screen]')).opacity),
    }
  }, ms)
  await expectOpeningShadow(layer, seek)
  const before = await seek(dropAt < 4500 ? dropAt - 500 : dropAt - 1999)
  expect(before.clip).toBe('none')
  if (dropAt >= 4500) {
    await expect(caption).toHaveCSS('opacity', '1')
    expect(await caption.locator('[data-prts-code]').evaluateAll(glyphs => glyphs.every(g =>
      getComputedStyle(g).color === getComputedStyle(g.parentElement).color
      && getComputedStyle(g, '::before').opacity === '0' && getComputedStyle(g).opacity === '1'
    ))).toBe(true)
  }
  const tear = await seek(dropAt + 20)
  expect(await layer.locator('[data-prts-signal-screen]').boundingBox()).toEqual(await layer.locator('[data-prts-signal-local]').boundingBox())
  expect(tear.scan).toBeGreaterThan(0)
  expect(tear.clip).toContain('prts-loss-0')
  expect(tear.filter).toContain('prts-row-slip')
  expect(tear).toMatchObject({ pupil: true, corner: false, drift: 'none', gap: 'none', chroma: 'none' })
  const clear = await seek(dropAt + 220)
  expect(clear).toMatchObject({ open: true, pupil: true, corner: true, lag: 0, opacity: 1, filter: 'none', clip: 'none' })
  expect(clear.strength).toBeLessThan(tear.strength)
  for (const [stage, offset] of [420, 520, 640, 750, 860].entries()) {
    const step = await seek(dropAt + offset)
    expect(step).toMatchObject({ drift: 'none', gap: 'none' })
    expect(step.clip).toContain('prts-loss-' + stage)
    expect(step.filter).toContain(['prts-row-shift', 'prts-row-slip', 'prts-row-shift', 'none', 'none'][stage])
    expect(step.pupil).toBe(true)
  }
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
  expect(await seek(dropAt + 920)).toMatchObject({ opacity: 0, scan: 0, spill: 0 })
  await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionStatus.set(new Map([
    ['fixture-session', { running: true, pendingInteraction: { kind: 'approval' } }],
  ])))
  await expect(layer).toHaveCount(0)
})

for (const [roll, reverse] of [[.015, true], [.85, false]]) test(
  `scan lines follow the ${reverse ? 'reverse' : 'forward'} search and clear during the blink`, async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
    const random = Math.random
    Math.random = () => window.sceneRolls?.shift() ?? window.motionRoll ?? random()
  })
  await mount(page, singleScene)
  await page.evaluate(roll => {
    window.sceneRolls = [.65, roll < .5 ? .58 : .25]
    window.motionRoll = roll
    const fill = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? a.fill(4) : fill(a)
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  }, roll)
  await startSeekableRun(page)
  const eye = page.locator('[data-prts-signal-eye]')
  await expect(eye).toHaveCount(1)
  const { turns, closed } = await eye.evaluate(eye => {
    const animations = eye.getAnimations({ subtree: true })
    const keys = name => animations.find(a => a.animationName === name).effect.getKeyframes()
    const opening = keys('prts-eye-open')
    const focus = keys('prts-eye-focus')
    function sample(ms) {
      for (const a of animations) { a.pause(); a.currentTime = ms }
      const style = selector => getComputedStyle(eye.querySelector(selector))
      return {
        lag: Number(style('[data-prts-eye-lag]').opacity),
        visibility: style('[data-prts-eye-lag]').visibility,
        mask: style('[data-prts-trail="long"]').clipPath,
        gap: style('[data-prts-eye-drift]').clipPath,
        chroma: style('[data-prts-eye-chroma]').filter,
      }
    }
    const turns = [3, 6].map(i => {
      const start = focus[i].offset * 9000
      return [sample(start - 1), sample(start + 32), sample(start + 94), sample(start + 235)]
    })
    const closed = opening.filter(f => f.offset > .4 && f.offset < .46 && f.d === opening[0].d)
      .map(f => sample(f.offset * 9000))
    return { turns, closed }
  })
  for (const [i, [before, early, peak, after]] of turns.entries()) {
    expect([before, early, peak, after].map(pose => pose.visibility)).toEqual(['hidden', 'visible', 'visible', 'hidden'])
    expect(before.lag).toBe(0)
    expect(early.lag).toBeGreaterThan(0)
    expect(peak.lag).toBeGreaterThan(early.lag)
    expect(peak.mask).toContain(reverse === (i === 0) ? 'prts-lag-2' : 'prts-lag-0')
    expect(after.lag).toBe(0)
  }
  if (!reverse) {
    expect(closed).toHaveLength(4)
    for (const pose of closed) expect(pose).toMatchObject({ lag: 0, gap: 'none', chroma: 'none' })
  }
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
    // Replay a take with a deep left cut, partial recovery, a second
    // failure and a separate right-side break during the smile.
    const fill = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1
      ? values.fill(105) : fill(values)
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
  await startSeekableRun(page)
  await expect(layer).toHaveAttribute('data-prts-conversation-signal', 'gaze')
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
  const sclera = await layer.locator('image#prts-sclera').evaluate(async node => {
    const image = new Image()
    image.src = node.getAttribute('href')
    await image.decode()
    return [image.naturalWidth / node.width.baseVal.value, image.naturalHeight / node.height.baseVal.value]
  })
  expect(sclera).toEqual([2, 2])
  await expect(layer.locator('[data-prts-eye-lag] use[href="#prts-sclera"]')).toHaveCount(2)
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
    const toLid = aperture.getScreenCTM().inverse()
    const pupil = new DOMPoint(center.cx.baseVal.value, center.cy.baseVal.value)
      .matrixTransform(toLid.multiply(center.getScreenCTM()))
    const outline = node.querySelector('[data-prts-eye-diamond]')
    const diamond = outline.getBBox()
    const diamondToLid = toLid.multiply(outline.getScreenCTM())
    const rim = node.querySelector('#prts-iris-art circle')
    const irisTop = new DOMPoint(rim.cx.baseVal.value, rim.cy.baseVal.value - rim.r.baseVal.value)
      .matrixTransform(toLid.multiply(rim.getScreenCTM()))
    return {
      topExposed: aperture.isPointInFill(irisTop),
      irisX: iris.e,
      irisY: iris.f,
      pupilFromInnerCorner: (pupil.x - eye.x) / eye.width,
      diamondTipsVisible: [diamond.y, diamond.y + diamond.height].every(y =>
        aperture.isPointInFill(new DOMPoint(center.cx.baseVal.value, y).matrixTransform(diamondToLid))),
      // Track the cheek below the iris, away from the stationary corners.
      lowerY: node.querySelector('[data-prts-eye-lower]').getPointAtLength(190).y,
      lash: getComputedStyle(node.querySelector('[data-prts-eye-lash]')).d,
      tips: getComputedStyle(node.querySelector('[data-prts-eye-lashes]')).d,
      opacity: Number(getComputedStyle(node.querySelector('[data-prts-signal-eye]')).opacity),
      distortion: getComputedStyle(node.querySelector('[data-prts-signal-screen]')).backdropFilter,
      strength: Number(getComputedStyle(node.querySelector('[data-prts-signal-screen]')).opacity),
      eyeBreak: getComputedStyle(node.querySelector('[data-prts-eye-feed]')).filter,
      drift: getComputedStyle(node.querySelector('[data-prts-eye-drift]')).filter,
      gap: getComputedStyle(node.querySelector('[data-prts-eye-drift]')).clipPath,
      chroma: getComputedStyle(node.querySelector('[data-prts-eye-chroma]')).filter,
      textBreak: getComputedStyle(local, '::after').backdropFilter,
      lag: Number(getComputedStyle(node.querySelector('[data-prts-eye-lag]')).opacity),
      delayedX: [...node.querySelectorAll('[data-prts-eye-delayed]')].map(iris =>
        new DOMMatrix(getComputedStyle(iris).transform).e),
      lashNoise: Number(getComputedStyle(node.querySelector('[data-prts-lash-noise]')).opacity),
      noise: Number(getComputedStyle(node, '::after').opacity),
      visible: aperture.isPointInFill(pupil),
      // The closed lid is curved, so its bounding box has height even at zero aperture.
      height: Array.from({ length: 90 }, (_, i) => 40 + i * 2)
        .filter(y => aperture.isPointInFill(new DOMPoint(276, y))).length,
      glow: Number(getComputedStyle(node.querySelector('[data-prts-eye-glow]')).opacity),
      spill: Number(getComputedStyle(node.querySelector('[data-prts-signal-frame]'), '::after').opacity),
      scan: Number(getComputedStyle(node.querySelector('[data-prts-signal-scan]')).opacity),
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
    const surfaces = [
      getComputedStyle(node, '::after'),
      getComputedStyle(node.querySelector('[data-prts-signal-local]')),
      getComputedStyle(node.querySelector('[data-prts-signal-screen]')),
    ]
    return Math.max(...surfaces.flatMap(style => {
      return [
        layer.top + parseFloat(style.top) - scroll.top,
        layer.right - parseFloat(style.right) - scroll.right,
        layer.bottom - parseFloat(style.bottom) - Math.min(scroll.bottom, seat.top),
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
    expect(burst.scan).toBeGreaterThan(0)
    expect(burst.distortion).toContain(time === 300 ? 'prts-signal-blocks' : 'prts-signal-fringe')
    expect(burst.noise).toBeGreaterThan(0)
    expect(burst.opacity).toBeGreaterThan(0)
    expect(burst.opacity).toBeLessThan(1)
    await expect(layer.locator('[data-prts-signal-screen]')).toHaveCSS('position', 'absolute')
    await expect(layer.locator('[popover]')).toHaveCount(0)
    await expect.poll(interferenceEdges).toBeLessThan(1)
    if (time === 300) await page.screenshot({ path: testInfo.outputPath('interference.png') })
  }
  await draft.evaluate(input => { input.style.removeProperty('height') })
  for (const [ms, mask] of [[300, /prts-acquire-0/], [410, /prts-acquire-1/], [510, /prts-acquire-2/],
    [600, /prts-acquire-1/], [650, 'none'], [1540, /prts-acquire-3/], [1800, 'none']]) {
    await seek(ms)
    await expect(layer.locator('[data-prts-eye-feed]')).toHaveCSS('clip-path', mask)
  }
  const shift = await seek(90)
  expect(shift.distortion).toContain('prts-signal-shift')
  expect(shift.noise).toBe(0)
  expect((await seek(230)).textBreak).toContain('prts-signal-tear')
  expect((await seek(1350)).textBreak).toContain('prts-signal-blocks')
  // The brief cyan/violet drift should follow only the outer lashes.
  const eyeClip = await layer.locator('[data-prts-signal-eye]').boundingBox()
  const sampleEye = async style => sharp(await page.screenshot({ clip: eyeClip, style })).raw().toBuffer()
  for (const ms of [2130, 5650]) {
    const pose = await seek(ms)
    expect(pose.eyeBreak).toContain('prts-lash-drift')
    const broken = await sampleEye()
    const intact = await sampleEye('[data-prts-eye-feed] { filter: none !important; }')
    expectEdgeDamage(broken, intact, Math.floor(eyeClip.width), pose, 1)
    expect(pose.lashNoise > 0).toBe(ms === 5650)
  }
  expect(await seek(5810)).toMatchObject({ eyeBreak: 'none', lashNoise: 0 })
  // Verify the painted edges on both sides, including the smiling pose.
  const noChroma = '[data-prts-eye-chroma] { filter: none !important; }'
  for (const [ms, region, side] of [[4950, 'left', -1], [5300, 'left', -1], [6850, 'right', 1]]) {
    const pose = await seek(ms)
    expect(pose.drift).toContain('prts-drift-' + region)
    expect(pose.gap).toContain('prts-gap-' + region)
    expect(pose.chroma).toContain('prts-chroma-' + region)
    const damaged = await sampleEye()
    const intact = await sampleEye(noChroma + '[data-prts-eye-drift] { filter: none !important; clip-path: none !important; }')
    expectEdgeDamage(damaged, intact, Math.floor(eyeClip.width), pose, side)
    // Isolate the two traces from the existing RGB shift in the iris.
    const uncoloured = await sampleEye(noChroma)
    let cyan = 0, magenta = 0
    for (let i = 0; i < damaged.length; i += 3) {
      const r = damaged[i] - uncoloured[i]
      const g = damaged[i + 1] - uncoloured[i + 1]
      const b = damaged[i + 2] - uncoloured[i + 2]
      if (g - r > 20 && b - r > 20) cyan++
      if (r - g > 20 && b - g > 20) magenta++
    }
    expect(Math.min(cyan, magenta)).toBeGreaterThan(8)
    // The missing silhouette alone should be visible even without RGB drift.
    const cut = await sampleEye(noChroma + '[data-prts-eye-drift] { filter: none !important; }')
    expectEdgeDamage(cut, intact, Math.floor(eyeClip.width), pose, side)
  }
  const recovery = await seek(5070)
  expect(recovery.drift).toBe('none')
  expect(recovery.chroma).toContain('prts-chroma-left')
  expect(recovery.gap).toContain('prts-mend-left')
  expect((await seek(5160)).gap).toContain('prts-relapse-left')
  // The same take also has deeper tears during search and eye contact.
  // Compare the live pupil against the identical pose without local damage.
  for (const ms of [4128, 5492, 5866]) {
    const pose = await seek(ms)
    const torn = await sampleEye()
    const clean = await sampleEye(noChroma + '[data-prts-eye-drift] { filter: none !important; clip-path: none !important; }')
    const width = Math.floor(eyeClip.width)
    let changed = 0, pupil = 0
    for (let i = 0; i < torn.length; i += 3) {
      const dx = (i / 3 % width) * 640 / width - (276 + pose.irisX)
      const dy = Math.floor(i / 3 / width) * 640 / width - (145 + pose.irisY)
      if (Math.hypot(dx / 30, dy / 38) >= 1) continue
      pupil++
      if ([0, 1, 2].some(c => Math.abs(torn[i + c] - clean[i + c]) > 12)) changed++
    }
    expect(changed / pupil).toBeGreaterThan(.015)
    expect(changed / pupil).toBeLessThan(.38)
  }
  for (const ms of [4500, 4710, 5230, 6700, 8150]) {
    expect(await seek(ms)).toMatchObject({ drift: 'none', gap: 'none', chroma: 'none' })
  }
  // The idle portions of the gaze must not sample the whole transcript.
  for (const time of [800, 1500, 1800, 2250, 3100, 3900, 4380, 4900, 5750, 6600, 7200, 7500, 8100]) {
    expect(await seek(time)).toMatchObject({ noise: 0, distortion: 'none', strength: 0 })
  }
  for (const time of [1100, 3270]) {
    const pulse = await seek(time)
    expect(pulse.distortion).toContain('prts-signal-shift')
    expect(pulse.distortion).toContain('prts-signal-fringe')
    expect(pulse.strength).toBeGreaterThan(0)
    expect(pulse.strength).toBeLessThan(shift.strength)
  }
  expect((await seek(8950)).scan).toBe(0)
  expect((await seek(9000)).strength).toBe(0)
  await expect(layer.locator('img')).toHaveCount(0)
  const diamond = layer.locator('[data-prts-eye-diamond]')
  await expect(diamond).toHaveCount(1)
  // Sample the resting lashes before the tremor, away from the first opening frame.
  await expectOpeningShadow(layer, seek)
  const closed = await seek(630)
  await page.screenshot({ path: testInfo.outputPath('closed.png') })
  const tremor = await seek(780)
  expect(tremor.lash).not.toBe(closed.lash)
  expect(tremor.height).toBeLessThanOrEqual(1)
  // The aperture opens continuously through the old half-open pose.
  const opening = await seek(1800)
  expect((await seek(1710)).height).toBeLessThan(opening.height)
  expect((await seek(1890)).height).toBeGreaterThan(opening.height)
  await page.screenshot({ path: testInfo.outputPath('opening.png') })
  const raised = await seek(2500)
  const settled = await seek(2600)
  expect(raised.height).toBe(settled.height)
  expect(opening.tips).not.toBe(raised.tips)
  expect(closed.lowerY).toBeLessThan(opening.lowerY)
  expect(opening.lowerY).toBeLessThan(raised.lowerY)
  const nasal = await seek(3000)
  // The two saccades vary in onset. Sample while the short copy is
  // moving and the long copy still shows the previous fixation.
  const turns = await layer.locator('[data-prts-eye-iris]').evaluate(iris => {
    const { effect } = iris.getAnimations().find(a => a.animationName === 'prts-eye-focus')
    const times = effect.getKeyframes().map(f => f.offset * effect.getTiming().duration)
    return [times.find(t => t >= 2640 && t <= 2710), times.find(t => t >= 3210 && t <= 3270)]
  })
  for (const [ms, side] of [[turns[0] + 94, 1], [turns[1] + 94, -1]]) {
    const long = await seek(ms - 112), short = await seek(ms - 64)
    const lagged = await seek(ms)
    expect(lagged.lag).toBeGreaterThan(0)
    expect(lagged.lag).toBeLessThan(1)
    expect(lagged.delayedX[0]).toBeCloseTo(long.irisX)
    expect(lagged.delayedX[1]).toBeCloseTo(short.irisX)
    expect((long.irisX - short.irisX) * side).toBeGreaterThan(5)
    expect((short.irisX - lagged.irisX) * side).toBeGreaterThan(5)
    const stale = await sampleEye()
    const fresh = await sampleEye('[data-prts-eye-lag] { visibility: hidden !important; }')
    expectEdgeDamage(stale, fresh, Math.floor(eyeClip.width), lagged, side)
  }
  expect((await seek(3050)).lag).toBe(0)
  expect((await seek(3600)).lag).toBe(0)
  // Compare the same opaque part of the iris with and without the
  // interference. Filtering only the chat behind it would leave it identical.
  await seek(3270)
  const clip = await diamond.boundingBox()
  const pixels = async style => sharp(await page.screenshot({ clip, style })).raw().toBuffer()
  const distorted = await pixels()
  const original = await pixels('[data-prts-conversation-signal] [data-prts-signal-screen] { visibility: hidden !important; }')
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
  // The search can travel just beyond centre before returning to eye contact.
  for (const pose of [opening, raised, settled, high]) {
    expect(pose.pupilFromInnerCorner).toBeLessThan(.53)
    expect(pose.pupilFromInnerCorner).toBeGreaterThan(open.pupilFromInnerCorner)
  }
  // A level gaze leaves room for both tips of the diamond between the lids.
  expect(open.pupilFromInnerCorner).toBeGreaterThan(.47)
  expect(open.pupilFromInnerCorner).toBeLessThan(.48)
  expect(open.diamondTipsVisible).toBe(true)
  expect(high.irisX - open.irisX).toBeGreaterThan(15)
  // The iris rises with the opening lid before the first lateral glance.
  expect(opening.irisY).toBeGreaterThan(raised.irisY + 5)
  expect(raised.irisY - open.irisY).toBeGreaterThan(10)
  for (const ms of [1800, 1950, 2100, 2250, 2430, 2600]) {
    expect((await seek(ms)).topExposed).toBe(false)
  }
  await seek(4500)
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
  expect(closed.spill).toBe(0)
  expect(open.spill).toBeGreaterThan(0)
  expect(recognition.spill).toBeGreaterThan(open.spill)
  expect(recognition.scan).toBe(0)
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
  // At 80 ms per character the cursor is on 不. Leave 见 between its glow
  // and the untouched punctuation sampled against the wallpaper.
  await seek(4700)
  await expect(glyphs.first()).not.toHaveCSS('text-shadow', 'none')
  const pending = await glyphs.last().boundingBox()
  const wallpaper = '[data-prts-signal-local] { background: repeating-linear-gradient(45deg, #cfbdaa 0 5px, #28364f 5px 10px); }'
  const sample = async style => sharp(await page.screenshot({ clip: pending, style: wallpaper + style })).raw().toBuffer()
  expect(await sample('')).toEqual(await sample('[data-prts-signal-caption] { visibility: hidden !important; }'))
  await expect(glyphs.first()).toHaveCSS('color', ink)
  await expect(glyphs.last()).toHaveCSS('color', 'rgba(0, 0, 0, 0)')
  await expect(glyphs.nth(1)).toHaveCSS('clip-path', /^polygon/)
  expect(await glyphs.nth(2).evaluate(node => [
    getComputedStyle(node, '::before').maskImage, getComputedStyle(node, '::before').opacity,
    getComputedStyle(node, '::after').opacity,
  ])).toEqual([expect.stringContaining('data:image/svg+xml'), '0.86', '1'])
  expect(recognition.eyeBreak).toBe('none')
  expect(recognition.distortion).not.toContain('prts-signal-shift')
  expect(recognition.irisX).toBe(open.irisX)
  expect(recognition.irisY).toBe(open.irisY)
  expect(recognition.diamondTipsVisible).toBe(true)
  expect(recognition.height).toBeGreaterThan(open.height + 6)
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
  if (vertical) {
    expect(textBox.height).toBeGreaterThan(textBox.width)
    expect((await glyphs.last().boundingBox()).y).toBeGreaterThan((await glyphs.first().boundingBox()).y)
    expect(left ? centerX - textBox.x - textBox.width : textBox.x - centerX).toBeGreaterThan(eyeBox.width * .37)
  } else {
    await expectCaptionBelow(layer)
  }
  await page.screenshot({ path: testInfo.outputPath('smile.png') })
  if (vertical) {
    // Closing the available margin temporarily must not redraw the side.
    const grid = page.locator('[data-prts-region="frame"]')
    const columns = await grid.evaluate(node => {
      const previous = node.style.gridTemplateColumns
      node.style.gridTemplateColumns = '0 360px 0'
      return previous
    })
    await expectCaptionBelow(layer)
    await grid.evaluate((node, previous) => { node.style.gridTemplateColumns = previous }, columns)
    await expect(caption).toHaveCSS('writing-mode', 'vertical-rl')
    await expect.poll(() => caption.boundingBox()).toEqual(textBox)
  }
  const lingering = await seek(7200)
  await expect(caption).toHaveCSS('opacity', '1')
  expect(lingering.height).toBe(smile.height)
  expect(lingering.lowerY).toBeCloseTo(smile.lowerY)
  expect(lingering.visible).toBe(true)
  expect(Math.abs(lingering.irisX - open.irisX)).toBeLessThan(3)
  const relaxed = await seek(7560)
  // The cheek no longer drops before the final close. The upper lid
  // travels most of the way, with no second opening under the iris.
  expect(Math.abs(relaxed.lowerY - smile.lowerY)).toBeLessThan(4)
  expect(relaxed.lowerY).toBeLessThanOrEqual(smile.lowerY)
  expect(smile.diamondTipsVisible).toBe(true)
  expect(relaxed.height).toBeLessThan(smile.height)
  const closing = await seek(7700)
  expect(closing.height).toBeLessThan(relaxed.height)
  expect(closing.height).toBeGreaterThan(1)
  await seek(7850)
  const fragments = await glyphs.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).clipPath))
  expect(fragments[0]).toBe('none')
  expect(fragments[2]).not.toBe('none')
  // The third glyph starts 80 ms late. At 350 ms into its own exit,
  // the second shift reverses the original -7 px offset.
  await seek(7930)
  const torn = await glyphs.nth(2).evaluate(node => {
    const style = getComputedStyle(node)
    return [Number(style.opacity), new DOMMatrix(style.transform).e]
  })
  expect(torn).toEqual([.54, 10.5])
  expect((await seek(8150)).eyeBreak).toContain('prts-lash-drift')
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
    // Document hit testing retargets shadow descendants to their host.
    const root = node.getRootNode()
    const onTop = document.elementFromPoint(x, y) === root.host && node.contains(root.elementFromPoint(x, y))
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

test('a returning greeting keeps the single-eye composition and scan effects', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('dsh.ui.prts.lastSignalLine', '不准忘记我。')
    const random = Math.random
    Math.random = () => window.sceneRolls?.shift() ?? random()
  })
  await mount(page, singleScene)
  await page.evaluate(() => {
    window.sceneRolls = [.6, 0]
    const main = document.querySelector('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = 'fixture-session'
  })
  await startSeekableRun(page)
  const layer = page.locator('[data-prts-conversation-signal="gaze"]')
  await expect(layer.locator('[data-prts-signal-caption]')).toHaveText('好久不见。')
  await expect(layer.locator('[data-prts-signal-eye]')).toHaveAttribute('viewBox', '0 0 640 300')
  await expect(layer.locator('[data-prts-eye-drift] [data-prts-eye-iris]')).toHaveCount(1)
  await expect(layer.locator('[data-prts-eye-lag]')).toHaveCount(1)
  const host = page.locator('[data-prts-signal-host]')
  await expect(host).toHaveCount(1)
  await page.addStyleTag({ content: '[data-prts-region="operation"] svg { display: none !important; }' })
  await expect(layer.locator('[data-prts-signal-eye]')).toHaveCSS('display', 'block')
  const frame = layer.locator('[data-prts-signal-frame]')
  await expect(frame).toHaveCSS('color', 'rgb(133, 128, 174)')
  await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.theme.setTheme('light'))
  await expect(frame).toHaveCSS('color', 'rgb(48, 38, 63)')
  await page.clock.fastForward(9000)
  await expect(layer).toHaveCount(0)
  await expect(host).toHaveCount(0)
})
