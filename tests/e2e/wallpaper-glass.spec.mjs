import { expect, test } from '@playwright/test'
import sharp from 'sharp'

const wallpaper = { id: '12345678-1234-1234-1234-123456789abc', width: 1440, height: 900 }
const frame = page => page.locator('[data-prts-region="frame"]')
const bubbles = '[data-chat-flow] :is([data-message-bubble], [data-prts-ai-surface])'

async function mount(page, backgroundMode, running, region = null) {
  const { width, height } = wallpaper
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' })
  await page.addInitScript(backgroundMode => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ revision: 1, value: {
      enabled: true, bootAnimation: false, motion: 'system', cursor: 'system', railDefaultHidden: true,
      conversationStyle: 'deck-chat', backgroundMode, bakerBlur: 8, sidebarBlur: 0, sessionFlow: true, sessionFlowStyle: 'resonance',
    } }))
  }, backgroundMode)
  const bands = Array.from({ length: 24 }, (_, i) =>
    `<rect x="${i * 60}" width="60" height="900" fill="hsl(${i * 75},75%,50%)"/>`).join('')
  const image = await sharp(Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    ${bands}<rect y="270" width="${width}" height="46" fill="white"/>
  </svg>`)).png().toBuffer()
  const slot = backgroundMode === 'full' ? 'full' : 'conversation'
  await page.route('**/prts-theme-api/backgrounds/configuration', route => route.fulfill({ json: {
    revision: 1, [slot]: { ...wallpaper, region },
    sidebar: { ...wallpaper, id: 'abcdef01-abcd-abcd-abcd-abcdef012345' },
  } }))
  await page.route('**/prts-theme-api/backgrounds/image/*', route => route.fulfill({ contentType: 'image/png', body: image }))
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', 'deck-chat')
  await page.mouse.move(900, 800)
  const scroll = page.locator('[data-conversation-scroll]')
  await scroll.evaluate((node, running) => {
    const { sessionList, sessionState, sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    const list = sessionList.getSnapshot()
    const id = list.current
    const session = { ...list.byId[id], running, retainedBy: { mainView: 1 } }
    sessionList.set({ ...list, byId: { ...list.byId, [id]: session }, jobsBySession: running ? list.jobsBySession : {} })
    if (!running) {
      sessionState.set({ ...sessionState.getSnapshot(), running: false, runningCalls: [] })
      sessionStatus.set(new Map([[id, { running: false }]]))
    }
    const main = node.closest('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    main.dataset.conversationSession = id
    node.style.cssText = 'height:500px;overflow:auto;scroll-behavior:auto'
    node.innerHTML = `<section data-chat-flow style="min-height:1600px;padding-top:100px">
      <div data-slot="conversation.chat.flow">
        <div data-chat-flow-kind="user">
          <div class="fixture_bubble" data-message-bubble><div data-markdown>用户消息</div></div>
        </div>
        <div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
          <div class="glass_root"><div class="glass_body">
            <div class="glass_markdown" data-markdown data-text-interaction-source>助手回复</div>
          </div></div>
        </div>
      </div>
    </section>`
  }, running)
  await expect(scroll.locator(bubbles)).toHaveCount(2)
  await expect(frame(page)).toHaveAttribute('data-prts-wallpaper-glass')
  return scroll
}

const glassImage = scroll => scroll.evaluate(node => getComputedStyle(node).getPropertyValue('--prts-wallpaper-glass'))
const cachedGlass = scroll => scroll.locator(bubbles).evaluateAll(nodes => nodes.map(node => {
  const style = getComputedStyle(node, '::before')
  return style.backdropFilter === 'none' && style.backgroundImage.includes('url(') && style.maskImage.includes('data:image/svg+xml')
}))

test('a new main transcript uses the existing texture synchronously without restyling the scrollport', async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  const original = await glassImage(scroll)
  expect(original).toContain('blob:')
  const result = await scroll.evaluate(async node => {
    const frame = node.closest('[data-prts-region="frame"]')
    const writes = []
    const observer = new MutationObserver(records => {
      for (const { target, attributeName } of records) {
        if (attributeName === 'data-prts-wallpaper-glass' || target.style.getPropertyValue('--prts-wallpaper-glass')) {
          writes.push(attributeName)
        }
      }
    })
    observer.observe(frame, { attributes: true, attributeFilter: ['data-prts-wallpaper-glass'] })
    const states = []
    for (let i = 0; i < 4; i++) {
      const next = node.cloneNode(true)
      observer.observe(next, { attributes: true, attributeFilter: ['style', 'data-prts-wallpaper-glass'] })
      node.replaceWith(next)
      node = next
      const bubble = node.querySelector('[data-message-bubble]')
      const cached = () => getComputedStyle(bubble, '::before').backgroundImage.includes('blob:')
      const initial = cached()
      await new Promise(requestAnimationFrame)
      states.push([initial, cached(), node.style.getPropertyValue('--prts-wallpaper-glass')])
    }
    observer.disconnect()
    return { states, writes }
  })
  expect(result.writes).toEqual([])
  expect(result.states).toEqual(Array(4).fill([true, true, '']))
  expect(await glassImage(scroll)).toBe(original)
})

test('replacing the frame releases its texture and prepares the new frame', async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  const original = await glassImage(scroll)
  const previous = await frame(page).elementHandle()
  await previous.evaluate(node => {
    const next = node.cloneNode(false)
    next.removeAttribute('data-prts-wallpaper-glass')
    next.style.removeProperty('--prts-wallpaper-glass')
    next.append(...node.childNodes)
    node.replaceWith(next)
  })
  await expect(frame(page)).toHaveAttribute('data-prts-wallpaper-glass')
  expect(await glassImage(scroll)).not.toBe(original)
  expect(await cachedGlass(scroll)).toEqual([true, true])
  expect(await previous.getAttribute('data-prts-wallpaper-glass')).toBeNull()
  expect(await previous.evaluate(node => node.style.getPropertyValue('--prts-wallpaper-glass'))).toBe('')
})

test('restoring the draft after a switch does not restyle the newly laid out history', async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  const cdp = await page.context().newCDPSession(page)
  const events = []
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value) {
      if (event.name === 'StyleResolver::ResolveStyle' || event.name === 'history-laid-out'
        || event.name === 'draft-restored') events.push(event)
    }
  })
  await cdp.send('Tracing.start', {
    categories: 'blink.user_timing,disabled-by-default-devtools.timeline.invalidationTracking',
    transferMode: 'ReportEvents',
  })
  try {
    await scroll.evaluate(async node => {
      const next = node.cloneNode(true)
      const history = document.createElement('div')
      history.id = 'history-probe'
      history.innerHTML = '<p>Long transcript</p>'.repeat(128)
      next.querySelector('[data-chat-flow]').prepend(history)
      node.replaceWith(next)
      // DSH first positions the transcript, then reads the draft height after
      // mutation observers have run. Count styles on the same history nodes.
      next.scrollTop = next.scrollHeight
      performance.mark('history-laid-out')
      await Promise.resolve()
      void next.scrollHeight
      performance.mark('draft-restored')
    })
  } finally {
    const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    await done
  }
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#history-probe' })
  const { node } = await cdp.send('DOM.describeNode', { nodeId })
  const start = events.find(e => e.name === 'history-laid-out').ts
  const end = events.find(e => e.name === 'draft-restored').ts
  const history = events.filter(e => e.args.data?.parentNodeId === node.backendNodeId)
  expect(new Set(history.filter(e => e.ts < start).map(e => e.args.data.nodeId)).size).toBe(128)
  expect(history.filter(e => e.ts >= start && e.ts < end)).toHaveLength(0)
})

test('embedded chats keep live glass beside and inside the main transcript', async ({ page }) => {
  const scroll = await mount(page, 'full', false)
  const result = await scroll.evaluate(node => {
    const main = node.closest('[data-conversation-variant="main"]')
    function embedded(parent) {
      const wrapper = document.createElement('div')
      wrapper.dataset.conversationVariant = 'embedded'
      wrapper.append(node.cloneNode(true))
      parent.append(wrapper)
      return wrapper
    }
    const sibling = embedded(main.parentElement)
    const nested = embedded(node.querySelector('[data-chat-flow]'))
    return [main, sibling, nested].map(container => {
      const style = getComputedStyle(container.querySelector('[data-message-bubble]'), '::before')
      return [style.backgroundImage.includes('blob:'), style.backdropFilter]
    })
  })
  expect(result).toEqual([[true, 'none'], [false, 'blur(8px) saturate(1.08)'], [false, 'blur(8px) saturate(1.08)']])
})

test('scrolling a running chat keeps the same glass without interrupting the sand', async ({ page }) => {
  const scroll = await mount(page, 'split', true)
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, true])
  const grains = page.locator('[data-prts-sand-frames]')
  await expect(grains).toBeVisible()
  const sand = await grains.evaluateHandle(async node => {
    const [animation] = node.getAnimations()
    await animation.ready
    return { animation, start: animation.currentTime }
  })
  const original = await glassImage(scroll)
  const moving = await scroll.evaluate(async (node, selector) => {
    const moved = new Promise(resolve => node.addEventListener('scroll', resolve, { once: true }))
    node.scrollTop = 48
    await moved
    await new Promise(requestAnimationFrame)
    return {
      cached: !!node.closest('[data-prts-wallpaper-glass]'),
      filters: [...node.querySelectorAll(selector)].map(bubble => getComputedStyle(bubble, '::before').backdropFilter),
    }
  }, bubbles)
  expect(moving).toEqual({ cached: true, filters: ['none', 'none'] })
  await expect(frame(page)).toHaveAttribute('data-prts-wallpaper-glass')
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, true])
  expect(await glassImage(scroll)).toBe(original)
  expect(await grains.evaluate((node, { animation, start }) => ({
    same: node.getAnimations()[0] === animation, advanced: animation.currentTime > start,
    state: animation.playState, speed: animation.playbackRate,
    fps: (animation.effect.getKeyframes().length - 1) * 1000 / animation.effect.getTiming().duration,
  }), sand)).toEqual({ same: true, advanced: true, state: 'running', speed: 1, fps: 24 })
})

test('wheel input and scrolling leave the wallpaper aligned beneath a tall reply', async ({ page }) => {
  const scroll = await mount(page, 'full', false)
  const body = scroll.locator('.glass_body')
  await body.evaluate(node => { node.style.cssText = 'height:1000px;width:100%' })
  const box = await body.boundingBox()
  // Sample the same screen pixels, clear of text and rounded edges. The
  // horizontal stripe catches a cached image moving along with the bubble.
  const clip = { x: Math.round(box.x + 24), y: 250, width: 240, height: 100 }
  const pixels = async () => sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
  await page.mouse.move(clip.x + 80, clip.y + 40)
  const before = await pixels()
  expect(new Set(before).size).toBeGreaterThan(20)
  // Chromium can round individual channels differently at tile boundaries.
  const checkPixels = async () => {
    const current = await pixels()
    let maxDelta = 0
    for (let i = 0; i < current.length; i++) maxDelta = Math.max(maxDelta, Math.abs(current[i] - before[i]))
    expect(maxDelta).toBeLessThanOrEqual(1)
  }
  const changes = await frame(page).evaluateHandle(node => {
    let count = 0
    const observer = new MutationObserver(records => { count += records.length })
    observer.observe(node, { attributes: true, attributeFilter: ['data-prts-wallpaper-glass'] })
    return () => { observer.disconnect(); return count }
  })
  // Even a wheel event at the boundary used to swap the entire chat to live blur.
  await page.mouse.wheel(0, -80)
  await page.mouse.wheel(0, 100)
  await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  await checkPixels()
  await page.waitForTimeout(400)
  await checkPixels()
  expect(await changes.evaluate(stop => stop())).toBe(0)
})

test('changing the wallpaper wash matches live glass without rebuilding the cache', async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  const original = await glassImage(scroll)
  const body = scroll.locator('.glass_body')
  await body.evaluate(node => { node.style.cssText = 'height:400px;width:100%' })
  const box = await body.boundingBox()
  // Stay inside the flat white band, away from text and the blur edges.
  const clip = { x: Math.round(box.x + 32), y: 289, width: 140, height: 8 }
  const brightness = async live => {
    await body.evaluate((node, live) => node.toggleAttribute('data-streaming', live), live)
    expect(await cachedGlass(scroll)).toEqual([true, !live])
    const pixels = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
    return pixels.reduce((sum, value) => sum + value, 0) / pixels.length
  }
  const levels = []
  for (const shade of ['0%', '65%']) {
    await page.evaluate(value => document.documentElement.style.setProperty('--prts-background-shade', value), shade)
    const cached = await brightness(false)
    expect(Math.abs(cached - await brightness(true))).toBeLessThan(2)
    expect(await glassImage(scroll)).toBe(original)
    levels.push(cached)
  }
  expect(levels[0] - levels[1]).toBeGreaterThan(60)
})

test('an idle chat releases cached glass when the wallpaper or deck chat is disabled', async ({ page }) => {
  const scroll = await mount(page, 'full', false)
  const configure = (key, value) => page.evaluate(([key, value]) => {
    const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
    return form.mutate([{ op: 'set', path: [key], value }], form.getSnapshot().revision)
  }, [key, value])
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, true])
  await configure('backgroundMode', 'off')
  await expect(frame(page)).not.toHaveAttribute('data-prts-wallpaper-glass')
  await expect.poll(() => cachedGlass(scroll)).toEqual([false, false])
  await configure('backgroundMode', 'full')
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, true])
  await configure('conversationStyle', 'native')
  await expect(frame(page)).not.toHaveAttribute('data-prts-wallpaper-glass')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', 'native')
})

test('restoring a completed chat and following layout changes keep the same glass', async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  const original = await glassImage(scroll)
  const states = await scroll.evaluate(async node => {
    const next = node.cloneNode(true)
    const flow = next.querySelector('[data-chat-flow]')
    flow.setAttribute('data-chat-following-tail', '')
    node.replaceWith(next)
    const states = []
    for (const height of [1600, 1660]) {
      const moved = new Promise(resolve => next.addEventListener('scroll', resolve, { once: true }))
      flow.style.minHeight = height + 'px'
      next.scrollTop = next.scrollHeight
      await moved
      await new Promise(requestAnimationFrame)
      const body = next.querySelector('[data-prts-ai-surface]')
      states.push({
        cached: !!next.closest('[data-prts-wallpaper-glass]'),
        color: getComputedStyle(body).backgroundColor,
        filter: getComputedStyle(body, '::before').backdropFilter,
      })
    }
    return states
  })
  for (const state of states) {
    expect(state).toEqual({ cached: true, color: 'rgba(0, 0, 0, 0)', filter: 'none' })
  }
  expect(await glassImage(scroll)).toBe(original)
})

for (const cached of [true, false]) test(`switching to a long chat paints the final reply before deferred marking (cached=${cached})`, async ({ page }) => {
  const scroll = await mount(page, 'split', false)
  if (!cached) {
    await page.evaluate(() => {
      const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
      return form.mutate([{ op: 'set', path: ['sessionFlow'], value: false }], form.getSnapshot().revision)
    })
    await expect(frame(page)).not.toHaveAttribute('data-prts-wallpaper-glass')
  }
  const result = await scroll.evaluate(async node => {
    const next = node.cloneNode(false)
    const reply = `<div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
      <div class="history_root"><div class="history_body"><div class="history_markdown">历史回复</div></div></div>
    </div>`
    next.innerHTML = `<section data-chat-flow data-chat-following-tail>${reply.repeat(256)}</section>`
    const body = next.querySelector('[data-chat-flow] > :last-child .history_body')
    const read = () => {
      const glass = getComputedStyle(body, '::before')
      return {
        background: getComputedStyle(body).backgroundColor, tint: glass.backgroundColor,
        image: glass.backgroundImage, blur: glass.backdropFilter, tail: glass.content, mask: glass.maskImage,
      }
    }
    const firstFrame = new Promise(resolve => requestAnimationFrame(() => resolve({
      marked: body.hasAttribute('data-prts-ai-surface'), style: read(),
    })))
    node.replaceWith(next)
    next.scrollTop = next.scrollHeight
    const first = await firstFrame
    while (!body.hasAttribute('data-prts-ai-surface')) await new Promise(requestAnimationFrame)
    return { first, settled: read() }
  })
  expect(result.first.marked).toBe(false)
  expect(result.settled.background).toBe('rgba(0, 0, 0, 0)')
  expect(result.settled.mask).toContain('data:image/svg+xml')
  expect(result.settled.blur).toBe(cached ? 'none' : 'blur(8px) saturate(1.08)')
  if (cached) expect(result.settled.image).toContain('blob:')
  expect(result.first.style).toEqual(result.settled)
})

test('following a growing reply keeps history cached and the active bubble live', async ({ page }) => {
  const scroll = await mount(page, 'split', true)
  const original = await glassImage(scroll)
  const flow = scroll.locator('[data-chat-flow]')
  await flow.evaluate(node => {
    node.setAttribute('data-chat-following-tail', '')
    node.querySelector('.glass_root').setAttribute('data-streaming', '')
  })
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, false])
  for (const height of [1600, 1640, 1680]) {
    const styles = await scroll.evaluate(async (node, height) => {
      const moved = new Promise(resolve => node.addEventListener('scroll', resolve, { once: true }))
      node.querySelector('[data-chat-flow]').style.minHeight = height + 'px'
      node.querySelector('.glass_markdown').append(' next')
      node.scrollTop = node.scrollHeight
      await moved
      await new Promise(requestAnimationFrame)
      const active = getComputedStyle(node.querySelector('[data-prts-ai-surface]'), '::before')
      return {
        cached: !!node.closest('[data-prts-wallpaper-glass]'),
        filter: active.backdropFilter, masked: active.maskImage.includes('data:image/svg+xml'),
      }
    }, height)
    expect(styles).toEqual({ cached: true, filter: 'blur(8px) saturate(1.08)', masked: true })
  }
  await flow.locator('[data-streaming]').evaluate(node => node.removeAttribute('data-streaming'))
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, true])
  expect(await glassImage(scroll)).toBe(original)
})

test('manual scrolling keeps history cached and streaming glass live with or without a follow marker', async ({ page }) => {
  const scroll = await mount(page, 'full', true)
  const original = await glassImage(scroll)
  const flow = scroll.locator('[data-chat-flow]')
  await flow.evaluate(node => {
    node.setAttribute('data-chat-following-tail', '')
    node.querySelector('[data-prts-ai-surface]').setAttribute('data-streaming', '')
    node.parentElement.scrollTop = node.parentElement.scrollHeight
  })
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, false])
  // The wheel reaches the theme before the host drops its follow marker.
  expect(await scroll.evaluate(node => {
    node.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    return !!node.closest('[data-prts-wallpaper-glass]')
  })).toBe(true)
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, false])
  const move = toBottom => scroll.evaluate(async (node, toBottom) => {
    const moved = new Promise(resolve => node.addEventListener('scroll', resolve, { once: true }))
    node.scrollTop = toBottom ? node.scrollHeight : 80
    await moved
    return !!node.closest('[data-prts-wallpaper-glass]')
  }, toBottom)
  expect(await move(false)).toBe(true)
  await flow.evaluate(node => node.removeAttribute('data-chat-following-tail'))
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, false])
  expect(await move(true)).toBe(true)
  await expect.poll(() => cachedGlass(scroll)).toEqual([true, false])
  expect(await glassImage(scroll)).toBe(original)
})

test('only a separate zero-blur sidebar can saturate its own image', async ({ page }) => {
  await mount(page, 'split', false)
  const sidebar = page.locator('[data-prts-region="sessions"]')
  const styles = () => sidebar.evaluate(node => {
    const layer = getComputedStyle(node, '::after')
    return [getComputedStyle(node, '::before').backdropFilter, layer.filter, layer.content]
  })
  expect(await styles()).toEqual(['none', 'saturate(1.15)', '""'])
  await page.evaluate(() => document.documentElement.style.setProperty('--prts-sidebar-blur', '10px'))
  expect(await styles()).toEqual(['blur(10px) saturate(1.15)', 'none', 'none'])
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--prts-sidebar-blur', '0px')
    document.documentElement.removeAttribute('data-prts-background-sidebar')
  })
  expect(await styles()).toEqual(['blur(0px) saturate(1.15)', 'none', 'none'])
})

test('resize discards an outdated decode and a failed rebuild leaves live glass', async ({ page }) => {
  const scroll = await mount(page, 'full', false)
  const first = await glassImage(scroll)
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    const revoke = URL.revokeObjectURL
    window.revoked = []
    URL.revokeObjectURL = url => { window.revoked.push(url); revoke(url) }
    HTMLImageElement.prototype.decode = function () {
      if (!this.src.startsWith('blob:')) return decode.call(this)
      HTMLImageElement.prototype.decode = decode
      window.delayedUrl = this.src
      return new Promise(resolve => { window.finishDecode = resolve })
    }
    document.documentElement.style.setProperty('--prts-baker-blur', '12px')
  })
  await page.waitForFunction(() => !!window.finishDecode)
  await expect(frame(page)).not.toHaveAttribute('data-prts-wallpaper-glass')
  expect(await page.evaluate(() => window.revoked.includes(window.delayedUrl))).toBe(false)
  expect(await page.evaluate(first => window.revoked.some(url => first.includes(url)), first)).toBe(true)
  await page.setViewportSize({ width: 1280, height: 820 })
  await expect(frame(page)).toHaveAttribute('data-prts-wallpaper-glass')
  const next = await glassImage(scroll)
  expect(next).not.toBe(first)
  await page.evaluate(() => window.finishDecode())
  await page.waitForFunction(() => window.revoked.includes(window.delayedUrl))
  expect(await glassImage(scroll)).toBe(next)
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = callback => { callback(null); window.encodeFailed = true }
    document.documentElement.style.setProperty('--prts-baker-blur', '10px')
  })
  await page.waitForFunction(() => window.encodeFailed)
  await expect(frame(page)).not.toHaveAttribute('data-prts-wallpaper-glass')
  expect(await glassImage(scroll)).toBe('')
  expect(await scroll.locator(bubbles).first().evaluate(node => getComputedStyle(node, '::before').backdropFilter))
    .toBe('blur(10px) saturate(1.08)')
})

test('the cached wallpaper follows the protected crop when the viewport narrows', async ({ page }) => {
  const scroll = await mount(page, 'full', false, { x: .9, y: 0, width: .1, height: 1 })
  const sample = x => scroll.evaluate(async (node, x) => {
    const image = new Image()
    image.src = getComputedStyle(node).getPropertyValue('--prts-wallpaper-glass').match(/blob:[^")]+/)[0]
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, -x, -450, innerWidth, innerHeight)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }, x)
  const original = await glassImage(scroll)
  const protectedBand = await sample(570)
  expect(await sample(300)).not.toEqual(protectedBand)
  // The right edge stays in view, so a 540px shrink moves x=570 to x=30.
  await page.setViewportSize({ width: 900, height: 900 })
  await expect.poll(() => glassImage(scroll)).not.toBe(original)
  await expect(frame(page)).toHaveAttribute('data-prts-wallpaper-glass')
  expect(await sample(30)).toEqual(protectedBand)
})
