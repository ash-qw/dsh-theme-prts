import { expect, test } from '@playwright/test'

for (const scheme of ['dark', 'light']) for (const width of [390, 1440]) {
  test(`embedded Baker chats retain independent groups, controls and pane geometry (${scheme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.addInitScript(scheme => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, bootAnimation: false, conversationStyle: 'deck-chat', scheme, motion: 'reduced', composerGlass: true,
    })), scheme)
    await page.goto('/tests/fixtures/rc2-harness.html')
    await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', 'deck-chat')
    await page.evaluate(() => {
      const pane = document.createElement('aside')
      pane.id = 'embedded-fixture'
      pane.style.cssText = 'position:fixed;right:0;top:30px;width:min(360px,100vw);height:850px;z-index:100;background:var(--prts-panel);overflow:auto'
      const reply = id => `<div id="${id}" data-chat-flow-kind="assistant-step"><div class="sidebar_body"><p>${id}：独立回复</p></div><button>复制</button></div>`
      pane.innerHTML = ['subagent', 'side'].map(id => `<section data-sidebar-chat id="${id}"><div data-conversation-session="${id}"><div data-conversation-scroll><div data-chat-flow-kind="user"><div data-message-bubble>测试输入</div></div>${reply(id+'-first')}${reply(id+'-second')}</div><div data-composer-seat style="box-sizing:border-box;padding:16px"><div data-composer-card style="position:relative"><div data-slot="conversation.input.model"><button aria-haspopup="menu">模型</button></div><div contenteditable data-composer-input role="textbox" aria-label="${id}输入"></div></div></div><button class="sidebar_toBottom">回到底部</button></div></section>`).join('')
      document.body.append(pane)
    })
    for (const id of ['subagent', 'side']) {
      const root = page.locator('#'+id)
      await expect(root.locator('[data-prts-ai-surface]')).toHaveCount(2)
      await expect(root.locator('[data-prts-avatar-hidden]')).toHaveCount(1)
      await expect(root.locator('[data-prts-glass-control="model"]')).toHaveCount(1)
      await expect(root.locator('[data-prts-composer-glass-surface]')).toHaveCount(1)
      await expect(root.locator('[data-prts-to-bottom]')).toHaveCount(1)
      await expect(root.locator('#'+id+'-first button')).toHaveAttribute('data-prts-conversation-control', 'micro')
      const geometry = await root.evaluate(node => {
        const first = node.querySelector('[data-chat-flow-kind="assistant-step"]')
        return { portrait: getComputedStyle(first, '::before').width,
          padding: getComputedStyle(first).paddingLeft, overflow: node.scrollWidth > node.clientWidth,
          bubble: getComputedStyle(first.querySelector('[data-prts-ai-surface]')).backgroundColor }
      })
      expect(geometry.portrait).toBe('52px')
      expect(geometry.padding).toBe('74px')
      expect(geometry.overflow).toBe(false)
      expect(geometry.bubble).not.toBe('rgba(0, 0, 0, 0)')
      await root.getByRole('textbox').fill(id+' 草稿')
    }
    await page.locator('#subagent-first').evaluate(node => node.setAttribute('hidden', ''))
    await expect(page.locator('#subagent-second')).not.toHaveAttribute('data-prts-avatar-hidden')
    await expect(page.locator('#side-second')).toHaveAttribute('data-prts-avatar-hidden')
    await page.locator('#subagent').evaluate(node => {
      window.detachedEmbedded = node
      node.remove()
    })
    await expect.poll(() => page.evaluate(() => window.detachedEmbedded.querySelectorAll('[data-prts-ai-surface], [data-prts-avatar-hidden], [data-prts-composer-signal], [data-prts-to-bottom]').length)).toBe(0)
    await expect(page.locator('#side').getByRole('textbox')).toHaveText('side 草稿')
    await page.locator('#embedded-fixture').screenshot({ path: `/tmp/prts-embedded-${scheme}-${width}.png` })
  })
}
