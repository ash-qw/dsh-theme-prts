import { expect, test } from '@playwright/test'

// The Chromium headless shell stubs window.find, even for visible text.
test.use({ channel: 'chromium' })

async function mount(page, conversationStyle = 'native') {
  await page.addInitScript(conversationStyle => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, conversationStyle,
  })), conversationStyle)
  await page.goto('/tests/fixtures/rc7-harness.html')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', conversationStyle)
  await page.addStyleTag({ content: `
    [data-conversation-scroll] { position:fixed; top:30px; left:350px; width:800px; height:400px; overflow:auto; }
    [data-chat-flow] { width:700px; margin:auto; }
    [data-chat-flow-kind] { display:flex; flex-direction:column; }
    .layout_body { display:flex; flex-direction:column; }
    .layout_markdown { padding:3px; border:1px solid; line-height:22px; font-size:var(--dsh-content-font-size,14px); }
    .layout_markdown p { margin:0; }
  ` })
  return page.evaluate(() => {
    const { sessionList } = window.__PRTS_FIXTURE_RUNTIME__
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
    const markup = '<div data-chat-flow><div data-slot="conversation.chat.flow">'
      + row('old:1', prose.replace('Existing', 'Archived')) + row('small', 'Short') + row('media', prose + '<img alt="image">')
      + row('stream', prose, 'data-streaming') + row('fold', prose + '<details><summary>More</summary></details>')
      + row('last') + '</div></div>'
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
    return window.showHistory(true)
  })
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
  test(`stable offscreen replies keep their dimensions on repeated returns (${style})`, async ({ page }) => {
    const initial = await mount(page, style)
    expect(initial.cached).toEqual([])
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
