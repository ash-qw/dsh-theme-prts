import { test, expect } from '@playwright/test'

const answer = '分支一，分支二\n' + 'long-path-without-spaces'.repeat(9)
const configure = (page, key, value) => page.evaluate(({ key, value }) => {
  const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
  return form.mutate([{ op: 'set', path: [key], value }], form.getSnapshot().revision)
}, { key, value })

async function mountReplies(page, { width = 1440, scheme = 'dark', style = 'native' } = {}) {
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript(conversationStyle => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
      revision: 1, value: { enabled: true, bootAnimation: false, motion: 'reduced', conversationStyle },
    }))
  }, style)
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await page.evaluate(({ scheme, answer }) => {
    window.__PRTS_FIXTURE_RUNTIME__.theme.setTheme(scheme)
    document.documentElement.lang = 'zh-CN'
    // Match the native RC.2 QuestionReplyBubble structure. Only the host owns the text and actions.
    const stage = document.createElement('section')
    stage.style.cssText = 'position:fixed;inset:75px auto auto 16px;width:min(660px,calc(100vw - 32px));z-index:20'
    for (const id of ['answered', 'raw']) {
      const reply = document.createElement('div')
      reply.setAttribute('data-question-reply', id)
      reply.setAttribute('data-reply-outcome', 'answered')
      reply.setAttribute('role', 'group')
      reply.setAttribute('aria-label', '问题与回答')
      reply.innerHTML = '<div class="host_bubbleWidth"><div class="host_bubble">' +
        (id === 'raw' ? '<p>原始回答\n第二行</p>' :
          '<dl><div><dt><span>路径</span></dt><dd></dd></div><div><dt><span>备注</span></dt><dd>已跳过</dd></div></dl>') +
        '</div></div><div class="host_actions"><span class="host_time">09:55</span><button aria-label="复制">⧉</button></div>'
      if (id === 'answered') reply.querySelector('dd').textContent = answer
      reply.querySelector('button').onclick = () => { reply.dataset.copied = reply.querySelector('dd,p').textContent }
      stage.append(reply)
    }
    document.querySelector('[data-prts-region="operation"]').append(stage)
  }, { scheme, answer })
  await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', style)
  return page.locator('[data-question-reply="answered"]')
}

for (const [scheme, style, width] of [['dark', 'native', 1440], ['light', 'deck-chat', 390]]) {
  test(`compiled question replies wrap long answers and preserve native actions (${scheme}, ${style}, ${width})`, async ({ page }) => {
    const reply = await mountReplies(page, { scheme, style, width })
    const content = reply.locator('dd').first()
    await expect(content).toHaveCSS('white-space', 'pre-wrap')
    await expect(content).toHaveCSS('overflow-wrap', 'anywhere')
    await expect(page.locator('[data-question-reply="raw"] p')).toHaveCSS('white-space', 'pre-wrap')
    expect(await content.textContent()).toBe(answer)
    await expect(reply.locator('dd').last()).toHaveText('已跳过')
    const frame = await reply.evaluate(node => {
      const style = getComputedStyle(node), before = getComputedStyle(node, '::before'), after = getComputedStyle(node, '::after')
      return {
        caption: before.content, events: [before.pointerEvents, after.pointerEvents],
        corners: after.backgroundImage.match(/conic-gradient/g)?.length,
        padding: style.paddingLeft, clipped: node.scrollWidth > node.clientWidth || node.getBoundingClientRect().right > innerWidth,
        counter: getComputedStyle(node.querySelector('dl'), '::after').content,
      }
    })
    expect(frame.caption).toContain('问答档案')
    expect(frame.counter).toContain('Q&A')
    expect(frame.events).toEqual(['none', 'none'])
    expect(frame.corners).toBe(4)
    expect(frame.padding).toBe(width <= 560 ? '14px' : '18px')
    expect(frame.clipped).toBe(false)
    await expect(reply).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
    await expect(reply.locator('.host_bubble')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    const copy = reply.getByRole('button', { name: '复制' })
    await page.keyboard.press('Tab')
    await copy.focus()
    await expect(copy).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    await expect(reply).toHaveAttribute('data-copied', answer)
    const rgb = scheme === 'dark' ? '23, 30, 35' : '235, 241, 243'
    for (const [mode, blur, alpha] of [['standard', 16, scheme === 'dark' ? .74 : .76], ['soft', 12, scheme === 'dark' ? .84 : .86], ['clear', 20, .68], ['off', 0]]) {
      expect(await configure(page, 'glass', mode)).toBe(true)
      await expect(reply).toHaveCSS('backdrop-filter', blur ? `blur(${blur}px) saturate(1.1)` : 'none')
      if (blur) await expect(reply).toHaveCSS('background-color', `rgba(${rgb}, ${alpha})`)
    }
    expect(await configure(page, 'enabled', false)).toBe(true)
    await expect(page.locator('html')).not.toHaveAttribute('data-dsh-prts')
    expect(await reply.evaluate(node => getComputedStyle(node, '::before').content)).toBe('none')
    expect(await content.textContent()).toBe(answer)
  })
}

test('question replies respect reduced transparency, higher contrast and forced colors', async ({ page }) => {
  const reply = await mountReplies(page)
  const session = await page.context().newCDPSession(page)
  await expect(reply).toHaveCSS('backdrop-filter', /blur/)
  for (const [name, value] of [['prefers-reduced-transparency', 'reduce'], ['prefers-contrast', 'more']]) {
    await session.send('Emulation.setEmulatedMedia', { features: [{ name, value }] })
    await expect(reply).toHaveCSS('backdrop-filter', 'none')
    if (name === 'prefers-contrast') {
      const ink = await reply.evaluate(node => getComputedStyle(node).color)
      await expect(reply.locator('dt').first()).toHaveCSS('color', ink)
    }
  }
  await session.detach()
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(reply).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await expect(reply).toHaveCSS('border-top-width', '1px')
  expect(await reply.locator('dd').first().textContent()).toBe(answer)
})
