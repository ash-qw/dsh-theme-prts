import { expect, test } from '@playwright/test'

// The Chromium headless shell stubs window.find, even for visible text.
test.use({ channel: 'chromium' })

async function mount(page, conversationStyle = 'native', { streaming = true, delayedScroll = false, running = false } = {}) {
  await page.addInitScript(conversationStyle => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, conversationStyle,
  })), conversationStyle)
  await page.goto('/tests/fixtures/rc7-harness.html')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', conversationStyle)
  await page.addStyleTag({ content: `
    [data-conversation-scroll] { position:fixed; top:30px; left:350px; width:800px; height:400px; overflow:auto; }
    [data-chat-flow] { width:var(--history-width, 700px); margin:auto; }
    [data-chat-flow-kind] { display:flex; flex-direction:column; }
    .layout_body { display:flex; flex-direction:column; }
    .layout_markdown { padding:3px; border:1px solid; line-height:22px; font-size:var(--dsh-content-font-size,14px); }
    .layout_markdown p { margin:0; }
  ` })
  return page.evaluate(({ streaming, delayedScroll, running }) => {
    const { sessionList, sessionEvents } = window.__PRTS_FIXTURE_RUNTIME__
    const scroll = document.querySelector('[data-conversation-scroll]')
    const main = scroll.closest('[data-slot="conversation"]')
    main.dataset.conversationVariant = 'main'
    const prose = '<p>Existing assistant reply. ' + 'Stable text that wraps. '.repeat(160) + '</p>'
    const row = (name, body = prose, attributes = '') => `
      <div data-chat-flow-kind="assistant-step" data-chat-group-part="response" data-chat-flow-key="${name}" ${attributes}>
        <div class="layout_root"><div class="layout_body">
          <div class="layout_markdown" data-markdown data-text-interaction-source>${body}</div>
        </div></div>
      </div>`
    const step = (turn, index, live = false) => row(`14:assistant-step${turn}:${index}`, prose,
      `data-chat-turn="${turn}"${live ? ' data-streaming' : ''}`)
    const history = running
      ? step(1, 1) + step(2, 1) + step(2, 2) + step(3, 1, true) + row('last')
      : row('old:1', prose.replace('Existing', 'Archived')) + row('small', 'Short') + row('media', prose + '<img alt="image">')
      + (streaming ? row('stream', prose, 'data-streaming') : '')
      + row('fold', prose + '<details><summary>More</summary></details>')
      + row('last')
    const markup = '<div data-chat-flow><div data-slot="conversation.chat.flow">' + history + '</div></div>'
    window.publishChange = (change, delta = 1) => sessionEvents.set({
      revision: sessionEvents.getSnapshot().revision + delta,
      change,
      get entries() { throw new Error('Layout caching must not materialize the event history') },
    })
    window.appendEvent = (type, turn, step = 1, delta = 1) => window.publishChange({
      kind: 'append',
      entries: [{ type: type === 'assistant/live-chunk' ? 'transient' : 'event', event: { type, data: { turn, step } } }],
    }, delta)
    window.readLayout = () => {
      const text = scroll.querySelector('[data-text-interaction-source]')
      const rect = text.getBoundingClientRect()
      const cached = [...scroll.querySelectorAll('[data-text-interaction-source]')]
        .filter(n => getComputedStyle(n).contentVisibility === 'auto')
        .map(n => n.closest('[data-chat-flow-key]').dataset.chatFlowKey)
      return { width: rect.width, height: rect.height, total: scroll.scrollHeight, cached }
    }
    window.showHistory = open => {
      const list = sessionList.getSnapshot()
      const session = list.byId['fixture-session']
      sessionList.set({ ...list, byId: { ...list.byId, 'fixture-session': {
        ...session, retainedBy: open ? { mainView: 1 } : { recentViews: 1 },
      } } })
      main.dataset.conversationSession = open ? 'fixture-session' : 'other'
      scroll.innerHTML = open ? markup : '<div data-chat-flow>Other session</div>'
      scroll.scrollTop = scroll.scrollHeight
      // Read synchronously just as the host restores its saved scroll position.
      if (open) return window.readLayout()
    }
    const initial = window.showHistory(true)
    if (delayedScroll) scroll.scrollTop = 0
    return initial
  }, { streaming, delayedScroll, running })
}

async function revisit(page) {
  // Let the post-render measurement settle, including the host's column observer.
  await page.waitForTimeout(400)
  return page.evaluate(() => {
    window.showHistory(false)
    return window.showHistory(true)
  })
}

for (const style of ['native', 'deck-chat']) {
  test(`background output preserves completed replies at scroll restoration (${style})`, async ({ page }) => {
    const initial = await mount(page, style, { running: true })
    const cached = ['14:assistant-step1:1', '14:assistant-step2:1', '14:assistant-step2:2']
    // The first visit ends before the trailing debounce, while the tail is still growing.
    const during = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      window.showHistory(false)
      for (let i = 0; i < 12; i++) window.appendEvent('assistant/live-chunk', 3)
      return window.showHistory(true)
    })
    expect(during).toEqual({ ...initial, cached })
    const result = await page.evaluate(() => {
      const sheet = document.adoptedStyleSheets.find(sheet => sheet.cssRules[0]?.style.contentVisibility === 'auto')
      const firstRule = sheet.cssRules[0]
      for (let i = 0; i < 40; i++) window.appendEvent('assistant/live-chunk', 3)
      const scroll = document.querySelector('[data-conversation-scroll]')
      return {
        layout: window.readLayout(), sameRule: sheet.cssRules[0] === firstRule,
        bottom: scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop,
      }
    })
    expect(result).toEqual({ layout: during, sameRule: true, bottom: 0 })
    const completed = await page.evaluate(() => {
      window.showHistory(false)
      window.appendEvent('assistant/message', 3)
      window.appendEvent('step/end', 3)
      window.publishChange({ kind: 'settle-assistant', attemptId: 'completed' })
      window.appendEvent('turn/end', 3)
      window.appendEvent('turn/start', 4)
      window.appendEvent('assistant/live-chunk', 4)
      return window.showHistory(true)
    })
    expect(completed).toEqual(during)
  })

  test(`switching pane widths reuses only exact history measurements (${style})`, async ({ page }) => {
    const wide = await mount(page, style, { streaming: false })
    const cached = () => page.evaluate(() => window.readLayout().cached)
    await expect.poll(cached).toEqual(['old:1'])
    const switchFrom = width => page.evaluate(async width => {
      window.showHistory(false)
      const scroll = document.querySelector('[data-conversation-scroll]')
      scroll.style.setProperty('--history-width', width + 'px')
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return window.showHistory(true)
    }, width)
    const narrow = await switchFrom(450)
    expect(narrow.cached).toEqual([])
    expect(narrow.height).toBeGreaterThan(wide.height)
    await expect.poll(cached).toEqual(['old:1'])
    expect(await switchFrom(700)).toEqual({ ...wide, cached: ['old:1'] })
    expect(await switchFrom(450)).toEqual({ ...narrow, cached: ['old:1'] })
    // While the host interpolates its columns, neither saved size applies.
    await page.locator('[data-conversation-scroll]').evaluate(scroll => scroll.style.setProperty('--history-width', '450.5px'))
    await expect.poll(cached).toEqual([])
    await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionEvents.set({ revision: 2 }))
    expect(await switchFrom(700)).toEqual(wide)
  })

  test(`first layout reuses measured offscreen text without changing the reading position (${style})`, async ({ page }) => {
    const initial = await mount(page, style, { streaming: false })
    expect(initial.cached).toEqual([])
    const read = () => page.evaluate(() => {
      const scroll = document.querySelector('[data-conversation-scroll]')
      return { ...window.readLayout(), bottom: scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop }
    })
    await expect.poll(read).toEqual({ ...initial, cached: ['old:1'], bottom: 0 })
    await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.sessionEvents.set({ revision: 1 }))
    expect(await read()).toEqual({ ...initial, bottom: 0 })
  })

  test(`stable offscreen replies keep their dimensions on repeated returns (${style})`, async ({ page }) => {
    const initial = await mount(page, style)
    expect(initial.cached).toEqual([])
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await page.evaluate(() => window.readLayout())).toEqual(initial)
    for (let i = 0; i < 3; i++) {
      expect(await revisit(page)).toEqual({ ...initial, cached: ['old:1'] })
    }
    const found = await page.evaluate(() => {
      window.getSelection().removeAllRanges()
      const success = window.find('Archived assistant reply.', false, false, true)
      return { success, selected: window.getSelection().toString(), layout: window.readLayout() }
    })
    expect(found.success).toBe(true)
    expect(found.selected).toBe('Archived assistant reply.')
    expect(found.layout).toEqual({ ...initial, cached: ['old:1'] })
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))
    await expect.poll(() => page.evaluate(() => window.readLayout().cached)).toEqual([])
  })
}

test('a streaming revisit can first match its measured width after the right pane settles', async ({ page }) => {
  const initial = await mount(page, 'native', { running: true })
  const before = await page.evaluate(async () => {
    const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await next()
    window.showHistory(false)
    const scroll = document.querySelector('[data-conversation-scroll]')
    scroll.style.setProperty('--history-width', '520px')
    await next()
    window.appendEvent('assistant/live-chunk', 3)
    const before = window.showHistory(true)
    await next()
    scroll.style.removeProperty('--history-width')
    return before
  })
  expect(before.cached).toEqual([])
  expect(before.height).toBeGreaterThan(initial.height)
  await expect.poll(() => page.evaluate(() => window.readLayout())).toEqual({
    ...initial, cached: ['14:assistant-step1:1', '14:assistant-step2:1', '14:assistant-step2:2'],
  })
})

test('a settled reply joins the cache and code wrapping only removes its own rule', async ({ page }) => {
  await mount(page, 'native', { running: true })
  const before = await revisit(page)
  const read = () => page.evaluate(() => window.readLayout())
  await page.evaluate(() => {
    window.appendEvent('assistant/message', 3)
    document.querySelector('[data-chat-turn="3"]').removeAttribute('data-streaming')
    window.appendEvent('turn/end', 3)
  })
  await expect.poll(read).toEqual({ ...before, cached: [...before.cached, '14:assistant-step3:1'] })
  await page.locator('[data-chat-turn="3"] [data-text-interaction-source]').evaluate(text => {
    text.dataset.codeWrap = 'false'
  })
  await expect.poll(read).toEqual(before)
  await page.waitForTimeout(250)
  expect(await read()).toEqual(before)
})

test('a retry hidden between chunks invalidates just the affected step in both widths', async ({ page }) => {
  await mount(page, 'native', { running: true })
  const all = ['14:assistant-step1:1', '14:assistant-step2:1', '14:assistant-step2:2']
  expect((await revisit(page)).cached).toEqual(all)
  const width = px => page.locator('[data-conversation-scroll]').evaluate((scroll, px) => {
    scroll.style.setProperty('--history-width', px + 'px')
  }, px)
  await width(550)
  expect((await revisit(page)).cached).toEqual(all)
  const retry = await page.evaluate(() => {
    window.showHistory(false)
    window.appendEvent('assistant/live-chunk', 3)
    window.appendEvent('llm/retry', 2, 1)
    window.appendEvent('assistant/live-chunk', 3)
    return window.showHistory(true).cached
  })
  expect(retry).toEqual([all[0], all[2]])
  await width(700)
  await expect.poll(() => page.evaluate(() => window.readLayout().cached)).toEqual(retry)
  await page.evaluate(() => window.appendEvent('turn/end', 2))
  expect(await page.evaluate(() => window.readLayout().cached)).toEqual([all[0]])
})

test('buffering older turns keeps only the identical suffix and rejects a rewritten reply', async ({ page }) => {
  await mount(page, 'deck-chat', { running: true })
  const all = ['14:assistant-step1:1', '14:assistant-step2:1', '14:assistant-step2:2']
  for (const scenario of ['trim', 'rewrite', 'partial-turn', 'gap', 'reload', 'oversized']) {
    expect((await revisit(page)).cached).toEqual(all)
    const cached = await page.evaluate(scenario => {
      const { sessionEvents } = window.__PRTS_FIXTURE_RUNTIME__
      const entries = [1, 2, 3].flatMap(turn => ['turn/start', 'assistant/message'].map(type =>
        ({ type: 'event', event: { type, data: { turn, step: 1 } } })))
      const chunk = { type: 'transient', event: { type: 'assistant/live-chunk', data: { turn: 3, step: 1 } } }
      if (scenario === 'oversized') entries.push(...Array(1024).fill(chunk))
      entries.push(chunk)
      const revision = sessionEvents.getSnapshot().revision + 1
      sessionEvents.set({ revision, entries, change: { kind: 'append', entries: [chunk] } })
      window.showHistory(false)
      const tail = entries.slice(scenario === 'partial-turn' ? 3 : 2)
      if (scenario === 'rewrite') tail[1] = structuredClone(tail[1])
      sessionEvents.set({
        revision: revision + (scenario === 'gap' ? 2 : 1), hasMore: scenario !== 'reload',
        entries: tail, change: { kind: 'replace', entries: tail },
      })
      window.appendEvent('assistant/live-chunk', 3)
      return window.showHistory(true).cached
    }, scenario)
    expect(cached, scenario).toEqual(scenario === 'trim' ? all.slice(1) : [])
    // The fixture restores its original full history for the next case.
    await page.evaluate(() => window.publishChange({ kind: 'prepend', entries: [] }))
  }
})

test('missed revisions and history replacement cannot be masked by a later live chunk', async ({ page }) => {
  await mount(page, 'native', { running: true })
  for (const change of ['gap', 'replace', 'prepend', 'unknown']) {
    expect((await revisit(page)).cached).toHaveLength(3)
    const cached = await page.evaluate(change => {
      window.showHistory(false)
      if (change === 'gap') window.appendEvent('assistant/live-chunk', 3, 1, 2)
      else window.publishChange({ kind: change, entries: [] })
      window.appendEvent('assistant/live-chunk', 3)
      return window.showHistory(true).cached
    }, change)
    expect(cached).toEqual([])
  }
})

test('a late scroll restoration still captures offscreen replies for the next visit', async ({ page }) => {
  const initial = await mount(page, 'native', { streaming: false, delayedScroll: true })
  // Under load DSH may restore the scroll position after the 180 ms measurement.
  await page.waitForTimeout(350)
  const beforeScroll = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const scroll = document.querySelector('[data-conversation-scroll]')
    const before = { ...window.readLayout(), top: scroll.scrollTop }
    scroll.scrollTop = scroll.scrollHeight
    return before
  })
  expect(beforeScroll).toEqual({ ...initial, top: 0 })
  expect(await revisit(page)).toEqual({ ...initial, cached: ['old:1'] })
})

test('a changed history, including retries with the same flow key, discards cached sizes', async ({ page }) => {
  await mount(page)
  expect((await revisit(page)).cached).toEqual(['old:1'])
  const result = await page.evaluate(() => {
    const { sessionEvents } = window.__PRTS_FIXTURE_RUNTIME__
    sessionEvents.set({ revision: 1 })
    return window.readLayout()
  })
  expect(result.cached).toEqual([])
  expect((await revisit(page)).cached).toEqual(['old:1'])
  const afterRetry = await page.evaluate(() => {
    window.showHistory(false)
    window.__PRTS_FIXTURE_RUNTIME__.sessionEvents.set({ revision: 2 })
    return window.showHistory(true)
  })
  expect(afterRetry.cached).toEqual([])
})

test('width handles, font changes and code wrapping invalidate measured boxes', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const initial = await mount(page)
  expect((await revisit(page)).cached).toEqual(['old:1'])
  await page.locator('[data-chat-flow]').evaluate(flow => { flow.style.width = '450px' })
  const cached = () => page.evaluate(() => window.readLayout().cached)
  await expect.poll(cached).toEqual([])
  expect((await page.evaluate(() => window.readLayout())).height).toBeGreaterThan(initial.height)
  await page.locator('[data-chat-flow]').evaluate(flow => { flow.style.width = '' })
  expect((await revisit(page)).cached).toEqual(['old:1'])
  await page.evaluate(() => document.body.style.setProperty('--dsh-content-font-size', '19px'))
  await expect.poll(cached).toEqual([])
  expect((await revisit(page)).cached).toEqual(['old:1'])
  await page.locator('[data-text-interaction-source]').first().evaluate(text => { text.dataset.codeWrap = 'false' })
  await expect.poll(cached).toEqual([])
  expect(errors).toEqual([])
})

for (const style of ['native', 'deck-chat']) {
  test(`folding keeps measured replies until DSH commits hidden (${style})`, async ({ page }) => {
    const initial = await mount(page, style, { streaming: false })
    const read = () => page.evaluate(() => window.readLayout())
    const measured = { ...initial, cached: ['old:1'] }
    await expect.poll(read).toEqual(measured)
    const row = page.locator('[data-chat-flow-key="old:1"]')
    const during = await row.evaluate(element => {
      // React marks the row before the host measures it in its layout effect.
      element.dataset.turnProcessHidden = 'true'
      const firstRead = window.readLayout()
      element.dataset.chatMotion = 'collapse'
      return [firstRead, window.readLayout()]
    })
    expect(during).toEqual([measured, measured])
    await row.evaluate(element => {
      delete element.dataset.chatMotion
      element.setAttribute('hidden', 'until-found')
    })
    expect((await read()).cached).toEqual([])
    expect(await row.evaluate(element => element.offsetHeight)).toBe(0)
    await row.evaluate(element => {
      delete element.dataset.turnProcessHidden
      element.removeAttribute('hidden')
    })
    expect(await read()).toEqual(measured)
  })

  test(`a newly settled work step can fold without revisiting the conversation (${style})`, async ({ page }) => {
    const initial = await mount(page, style, { running: true })
    await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const step = document.querySelector('[data-chat-turn="3"]')
      step.dataset.turnProcessMember = 'true'
      step.removeAttribute('data-streaming')
      window.appendEvent('assistant/message', 3)
      window.appendEvent('turn/end', 3)
    })
    const cached = ['14:assistant-step1:1', '14:assistant-step2:1', '14:assistant-step2:2', '14:assistant-step3:1']
    await expect.poll(() => page.evaluate(() => window.readLayout())).toEqual({ ...initial, cached })
    const during = await page.evaluate(() => {
      window.appendEvent('turn/start', 4)
      document.querySelector('[data-chat-turn="3"]').dataset.turnProcessHidden = 'true'
      return window.readLayout()
    })
    expect(during).toEqual({ ...initial, cached })
    // A late update invalidates this step. A refresh during the animation
    // must not put its partially collapsed box back into the cache.
    await page.evaluate(() => window.appendEvent('turn/end', 3))
    const remaining = { ...initial, cached: cached.slice(0, -1) }
    expect(await page.evaluate(() => window.readLayout())).toEqual(remaining)
    expect(await revisit(page)).toEqual(remaining)
  })

  test(`searchable work steps keep their native layout during folding (${style})`, async ({ page }) => {
    await mount(page, style)
    const measured = await page.locator('[data-chat-flow]').first().evaluate(flow => {
      const group = document.createElement('div')
      group.setAttribute('data-step-process', '')
      group.innerHTML = `
        <div hidden>Ordinary hidden header</div>
        <div data-step-process-body hidden="until-found">
          <div id="folded-step" data-chat-flow-key="work" style="height:24px">Searchable work step</div>
        </div>`
      flow.append(group)
      const [header, body] = group.children
      // DSH measures the inner row before it decides whether to hide it immediately.
      return { header: getComputedStyle(header).display, body: body.offsetHeight, row: body.firstElementChild.offsetHeight }
    })
    expect(measured).toEqual({ header: 'none', body: 0, row: 24 })
    await page.evaluate(() => { location.hash = 'folded-step' })
    await expect(page.locator('[data-step-process-body]:has(#folded-step)')).not.toHaveAttribute('hidden')
    await expect(page.locator('#folded-step')).toBeVisible()
  })
}
