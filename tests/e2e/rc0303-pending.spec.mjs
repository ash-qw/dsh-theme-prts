import { test, expect } from '@playwright/test'

for (const { id, subject, prompt } of [
  { id: 'cua-app-access', subject: '预览应用', prompt: '允许智能体自动操作此应用吗？' },
  { id: 'cua-system-input', prompt: '允许智能体使用系统鼠标和键盘吗？' },
]) {
  test(`RC3 ${id} stays read-only and reflects the host countdown in the session preview`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, bootAnimation: false,
    })))
    await page.goto('/tests/fixtures/rc7-harness.html')
    await page.evaluate(({ id, subject, prompt }) => {
      const runtime = window.__PRTS_FIXTURE_RUNTIME__
      const listeners = new Set()
      let snapshot = {}
      runtime.holds = 0
      runtime.tick = ms => {
        snapshot = ms === null ? {} : { autoReject: { remainingMs: ms, hold: () => { runtime.holds++ } } }
        for (const listener of listeners) listener()
      }
      const pendingInteraction = {
        kind: 'question',
        questions: [{
          id, question: 'Allow computer use?', detail: 'Check the details in the conversation.',
          options: [{ label: 'Allow for this session' }, { label: 'Deny' }],
          intent: { kind: 'approval', subject: subject && { name: subject }, display: { question: { zh: prompt } } },
        }],
        getSnapshot: () => snapshot,
        subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
        answer: () => { throw new Error('Native approval must stay in the conversation') },
      }
      runtime.sessionStatus.set(new Map([['fixture-session', { pendingInteraction }]]))
    }, { id, subject, prompt })
    await page.locator('[data-prts-session-summary-trigger="warning"]').hover()
    const row = page.locator('[data-prts-session-summary-item="fixture-session"]')
    await expect(row).toContainText('待授权')
    await row.hover()
    const panel = page.locator('[data-prts-summary-reply][data-prts-preview-question]:visible')
    await expect(panel).toContainText(subject ? subject + '：' + prompt : prompt)
    await expect(panel.getByRole('button')).toHaveCount(1)
    const enter = panel.getByRole('button', { name: '进入会话' })
    await enter.focus()
    await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.tick(9200))
    const timer = panel.getByRole('timer')
    await expect(timer).toHaveText('10 秒后超时')
    await expect(timer).toHaveCSS('font-variant-numeric', 'tabular-nums')
    await timer.hover()
    await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.tick(8600))
    await expect(timer).toHaveText('9 秒后超时')
    await expect(enter).toBeFocused()
    expect(await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.holds)).toBe(0)
    await page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.tick(null))
    await expect(timer).toHaveCount(0)
    await enter.click()
    await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.openedSessionIds)).toEqual(['fixture-session'])
  })
}

test('RC3 approval keeps risk details separate from countdown and permission buttons', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false,
  })))
  await page.goto('/tests/fixtures/rc2-harness.html')
  await page.locator('[data-prts-region="operation"]').evaluate(operation => {
    operation.insertAdjacentHTML('beforeend', `<div data-approval-key="fixture" style="position:fixed;left:430px;top:210px;z-index:10">
      <div data-approval-scroll><button class="host_warningTrigger" aria-haspopup="dialog">风险</button></div>
      <div class="host_actions"><button class="host_reject">拒绝 (30s)</button><button>本会话允许</button></div>
    </div>`)
  })
  const card = page.locator('[data-approval-key="fixture"]')
  const warning = card.getByRole('button', { name: '风险' })
  await warning.hover()
  await expect(warning).not.toHaveAttribute('data-prts-conversation-control')
  await expect(warning).not.toHaveAttribute('data-prts-corner-target')
  const reject = card.getByRole('button', { name: /拒绝/ })
  await expect(reject).toHaveAttribute('data-prts-conversation-control', 'danger')
  await reject.hover()
  await expect(reject).toHaveAttribute('data-prts-corner-target', '')
  await reject.evaluate(button => { button.textContent = '拒绝' })
  await expect(reject).toHaveAttribute('data-prts-conversation-control', 'danger')
  await expect(card.getByRole('button', { name: '本会话允许' })).toHaveAttribute('data-prts-conversation-control', 'cta')
})
