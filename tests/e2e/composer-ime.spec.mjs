import { expect, test } from '@playwright/test'

test('Chinese composition keeps long history out of composer updates', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: {
      enabled: true, bootAnimation: false, conversationStyle: 'deck-chat',
      sessionFlow: true, backgroundMode: 'split', composerGlass: true,
    },
  })))
  await page.setViewportSize({ width: 1694, height: 1005 })
  await page.goto('/tests/fixtures/rc2-harness.html?native-forms')
  await expect(page.locator('[data-composer-card]')).toHaveAttribute('data-prts-composer-glass-active', '')
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important }' })
  const input = page.locator('[data-composer-input]')
  await input.evaluate(editor => {
    const root = document.documentElement
    root.setAttribute('data-prts-background-conversation', '')
    root.style.setProperty('--prts-background-conversation', 'linear-gradient(#25303a, #121a20)')
    const flow = document.createElement('section')
    flow.setAttribute('data-chat-flow', '')
    const text = '<p>一段历史回复。<strong>重点</strong></p>'.repeat(8)
    const steps = '<div data-step-process hidden><div><span>执行步骤</span></div></div>'.repeat(28)
    flow.innerHTML = `${steps}<div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
      <div class="history_root"><div class="history_body"><div data-markdown>${text}</div></div></div>
    </div>`.repeat(60)
    for (const row of flow.querySelectorAll('[data-chat-flow-kind]')) {
      row.append(document.createElement('button'))
    }
    editor.closest('[data-composer-seat]').dataset.conversationRegion = 'composer'
    const scroll = editor.closest('[data-conversation-scroll]')
    scroll.style.cssText = 'height: 600px; overflow: auto'
    scroll.prepend(flow)
    scroll.scrollTop = scroll.scrollHeight
    editor.replaceChildren()
    for (let node = editor; node && node !== scroll.parentElement; node = node.parentElement) {
      node.classList.add('ime-test-ancestor')
    }
    // The fixture has no Lexical. Mirror its composition flag and placeholder
    // churn without replacing the browser's live composition range.
    const placeholder = document.createElement('div')
    editor.addEventListener('compositionstart', () => {
      editor.setAttribute('data-composer-composing', '')
      editor.after(placeholder)
    })
    editor.addEventListener('compositionend', () => {
      editor.removeAttribute('data-composer-composing')
      placeholder.remove()
    })
  })
  await expect(page.locator('[data-chat-flow] [data-prts-ai-surface]')).toHaveCount(60)
  await expect(page.locator('[data-chat-flow] [data-prts-conversation-control]')).toHaveCount(60)
  await input.focus()
  await input.scrollIntoViewIfNeeded()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const styleTime = async () => (await cdp.send('Performance.getMetrics')).metrics
    .find(metric => metric.name === 'RecalcStyleDuration').value * 1000
  await page.evaluate(async () => {
    for (const animation of document.getAnimations()) animation.pause()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const operation = document.querySelector('[data-prts-region="operation"]')
    const contains = operation.contains
    let historyChecks = 0
    operation.contains = function (node) {
      if (node?.matches?.('[data-chat-flow] button')) historyChecks++
      return contains.call(this, node)
    }
    const tasks = []
    const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(e => e.duration)))
    observer.observe({ type: 'longtask' })
    window.finishImeSample = () => {
      observer.disconnect()
      delete operation.contains
      return { tasks, historyChecks }
    }
  })
  // Trace the actual invalidations. Wall time also includes Chromium's native
  // selection work and varies considerably with machine load.
  let tracked = 0
  const invalidations = []
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value) {
      if (event.name !== 'StyleRecalcInvalidationTracking') continue
      tracked++
      const { data } = event.args
      if (data.reason === 'Affected by :has()' && data.nodeName?.includes('ime-test-ancestor')) {
        invalidations.push(data.nodeName)
      }
    }
  })
  await cdp.send('Tracing.start', {
    categories: 'disabled-by-default-devtools.timeline.invalidationTracking',
    transferMode: 'ReportEvents',
  })
  const start = await styleTime()
  for (let i = 0; i < 5; i++) {
    for (const text of ['n', 'ni', 'nih', 'niha', 'nihao']) {
      await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    }
    await cdp.send('Input.insertText', { text: '你好' })
  }
  const styleMs = await styleTime() - start
  const { tasks, historyChecks } = await page.evaluate(() => window.finishImeSample())
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
  await cdp.send('Tracing.end')
  await done
  await expect(input).toHaveText('你好'.repeat(5))
  await expect(input).not.toHaveAttribute('data-composer-composing')
  await testInfo.attach('ime-profile', {
    body: JSON.stringify({ styleMs, tasks, tracked, invalidations, historyChecks }), contentType: 'application/json',
  })
  expect(tracked).toBeGreaterThan(0)
  expect(invalidations).toEqual([])
  expect(historyChecks).toBe(0)
})
