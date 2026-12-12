import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createEmbeddedConversationAdapter } from '../src/client/embedded-conversation-adapter.js'

const reply = text => `<div data-chat-flow-kind="assistant-step"><div class="reply_body"><p>${text}</p></div></div>`
const flush = window => new Promise(resolve => window.setTimeout(resolve, 40))

test('embedded conversations isolate avatar groups, follow tab moves and clean up detached occurrences', async () => {
  const dom = new JSDOM('<main data-prts-region="operation"></main><aside></aside>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createEmbeddedConversationAdapter({ document, window: dom.window })
  adapter.start({ conversationStyle: 'deck-chat', bakerGroupAvatars: true })
  const chats = ['child', 'side'].map(id => {
    const root = document.createElement('section')
    root.setAttribute('data-sidebar-chat', '')
    root.innerHTML = `<div data-conversation-session="${id}"><div data-conversation-scroll>${reply('first')}${reply('second')}</div><div data-composer-card><button aria-haspopup="menu">model</button></div><button class="chat_toBottom">down</button></div>`
    document.querySelector('aside').append(root)
    return root
  })
  await flush(dom.window)
  for (const root of chats) {
    assert.equal(root.querySelectorAll('[data-prts-ai-surface]').length, 2)
    assert.equal(root.querySelectorAll('[data-prts-avatar-hidden]').length, 1)
    assert.equal(root.querySelectorAll('[data-prts-composer-signal]').length, 1)
    assert.equal(root.querySelector('[aria-haspopup]').getAttribute('data-prts-glass-control'), 'action')
    assert.ok(root.querySelector('[data-prts-to-bottom]'))
  }
  const floating = document.createElement('div')
  document.body.append(floating)
  floating.append(chats[0])
  await flush(dom.window)
  assert.equal(chats[0].querySelectorAll('[data-prts-composer-signal]').length, 1)
  chats[0].remove()
  await flush(dom.window)
  assert.equal(chats[0].querySelectorAll('[data-prts-ai-surface], [data-prts-avatar-hidden], [data-prts-composer-signal], [data-prts-to-bottom], [data-prts-glass-control]').length, 0)
  assert.equal(chats[1].querySelectorAll('[data-prts-avatar-hidden]').length, 1)
  adapter.start({ conversationStyle: 'native' })
  assert.equal(chats[1].querySelectorAll('[data-prts-ai-surface], [data-prts-avatar-hidden]').length, 0)
  adapter.start({ conversationStyle: 'deck-chat', bakerGroupAvatars: false })
  assert.equal(chats[1].querySelectorAll('[data-prts-ai-surface]').length, 2)
  assert.equal(chats[1].querySelectorAll('[data-prts-avatar-hidden]').length, 0)
  adapter.dispose()
  assert.equal(chats[1].querySelectorAll('[data-prts-ai-surface], [data-prts-composer-signal], [data-prts-to-bottom], [data-prts-glass-control]').length, 0)
  dom.window.close()
})
