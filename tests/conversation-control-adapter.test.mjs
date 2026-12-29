import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

import { CONVERSATION_CONTROL_ATTRIBUTE, createConversationControlAdapter } from '../src/client/conversation-control-adapter.js'

function flush(window) {
  return new Promise(resolve => window.setTimeout(resolve, 24))
}

test('classifies only stable conversation controls without depending on localized text', async () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <main data-prts-region="operation">
      <header><button class="nL4_yW_sessionLogButton"><span>任意语言</span></button></header>
      <div class="Md3f7G_older extra"><div class="inner_olderLabel"><button id="history">任意语言</button></div></div>
      <div class="other_olderLabel"><button id="similar">任意语言</button></div>
      <div data-produced-files-row><button>report.md</button></div>
      <button class="P4kPIW_showFolder">任意语言</button>
      <article data-chat-flow-kind="assistant-step">
        <button class="o3BgMG_inspectButton">任意语言</button>
        <button aria-label="copy"><svg></svg></button>
        <div data-presented-file><button class="host_cardPreview" aria-label="Preview file"></button></div>
      </article>
      <article data-chat-flow-kind="turn-trigger"><section data-turn-trigger><button id="notice-header">收到任务消息</button></section></article>
      <section data-approval-key="approval-1">
        <div data-approval-scroll><button class="fixture_warningTrigger" aria-haspopup="dialog">风险</button></div>
        <button class="fixture_reject">拒绝 (30s)</button>
        <button>任意语言</button>
      </section>
      <a href="/file">普通链接</a>
    </main>
    <button class="outside_sessionLogButton">外部</button>
  </body></html>`, { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createConversationControlAdapter({ document, window: dom.window })
  adapter.start()

  const kinds = [...document.querySelectorAll(`[${CONVERSATION_CONTROL_ATTRIBUTE}]`)]
    .map(node => node.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE))
    .sort()
  assert.deepEqual(kinds, ['cta', 'danger', 'file', 'header', 'inspect', 'micro', 'utility', 'utility'])
  assert.equal(document.querySelector('#history').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'utility')
  assert.equal(document.querySelector('#similar').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('.host_cardPreview').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('#notice-header').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('.fixture_warningTrigger').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('.fixture_reject').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'danger')
  assert.equal(document.querySelector('a').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('.outside_sessionLogButton').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)

  const oldHeader = document.querySelector('.nL4_yW_sessionLogButton')
  oldHeader.remove()
  const replacement = document.createElement('button')
  replacement.className = 'future_sessionLogButton'
  document.querySelector('[data-prts-region="operation"] header').append(replacement)
  await flush(dom.window)
  assert.equal(oldHeader.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(replacement.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'header')

  adapter.dispose()
  assert.equal(document.querySelectorAll(`[${CONVERSATION_CONTROL_ATTRIBUTE}]`).length, 0)
})

test('preserves process and compaction controls across states without excluding neighboring actions', async () => {
  const dom = new JSDOM(`<main data-prts-region="operation"><article data-chat-flow-kind="turn-process">
    <button data-turn-process="1" aria-expanded="false">已完成</button>
    <button data-turn-process="2" disabled>Stopped</button>
    <button><span data-compaction-disclosure="collapsed">上下文压缩</span></button>
    <button data-compaction-seq="12" aria-busy="false">在侧栏查看压缩摘要</button>
    <button aria-label="copy">Copy</button>
  </article></main>`, { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createConversationControlAdapter({ document, window: dom.window })
  adapter.start()
  for (const button of document.querySelectorAll('[data-turn-process], [data-compaction-seq], button:has([data-compaction-disclosure])')) {
    assert.equal(button.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  }
  const action = document.querySelector('[aria-label="copy"]')
  assert.equal(action.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  action.setAttribute('data-turn-process', '3')
  await flush(dom.window)
  assert.equal(action.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  action.setAttribute('aria-expanded', 'true')
  action.textContent = '失败'
  await flush(dom.window)
  assert.equal(action.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  action.removeAttribute('data-turn-process')
  await flush(dom.window)
  assert.equal(action.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  action.setAttribute('data-compaction-seq', '13')
  await flush(dom.window)
  assert.equal(action.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  action.removeAttribute('data-compaction-seq')
  await flush(dom.window)
  assert.equal(action.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  adapter.dispose()
  dom.window.close()
})


test('styles file cards and Markdown mentions while preserving compact tool links',()=>{
  const dom=new JSDOM(`<main data-prts-region="operation"><article data-chat-flow-kind="assistant-step">
    <button class="future_header"><span class="future_tile"></span><span class="future_titles">文件</span></button>
    <button class="future_fileLink">文件</button><button class="_fileMention_hash_1 _fileLink_hash_2">文件</button>
    <button class="other_header">其它操作</button>
    <div data-presented-file><button class="future_cardPreview"></button></div>
  </article></main>`,{pretendToBeVisual:true})
  const {document}=dom.window,adapter=createConversationControlAdapter({document,window:dom.window})
  adapter.start()
  assert.equal(document.querySelectorAll('[data-prts-conversation-control="file"]').length,2)
  assert.equal(document.querySelector('.future_fileLink').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE),false)
  assert.equal(document.querySelector('.other_header').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE),'micro')
  assert.equal(document.querySelector('.future_cardPreview').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE),false)
  adapter.dispose();assert.equal(document.querySelectorAll('[data-prts-conversation-control]').length,0)
  dom.window.close()
})

test('rebinds a replaced conversation region and releases its shared frame',()=>{
  const dom=new JSDOM('<main data-prts-region="operation"><article data-chat-flow-kind="assistant-step"><button>复制</button></article></main>',{pretendToBeVisual:true})
  const {document}=dom.window,adapter=createConversationControlAdapter({document,window:dom.window})
  adapter.start()
  const original=document.querySelector('[data-prts-body-target-frame]')
  for(let i=0;i<10;i++)adapter.start()
  assert.equal(document.querySelectorAll('[data-prts-body-target-frame]').length,1)
  document.querySelector('main').outerHTML='<main data-prts-region="operation"><article data-chat-flow-kind="assistant-step"><button>重试</button></article></main>'
  adapter.start()
  assert.equal(original.isConnected,false)
  assert.equal(document.querySelectorAll('[data-prts-body-target-frame]').length,1)
  assert.equal(document.querySelector('button').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE),'micro')
  document.querySelector('main').remove()
  adapter.start()
  assert.equal(document.querySelectorAll('[data-prts-body-target-frame]').length,0)
  adapter.dispose();dom.window.close()
})


test('native clock actions still follow their final owner and leave special controls alone', async t => {
  const { window } = new JSDOM(`<main data-prts-region="operation">
    <article data-chat-flow-kind="turn-tail"><div data-clock="end">
      <button class="host_action" id="copy">复制</button>
      <div data-produced-files-row><button class="plugin_action" id="file">文件</button></div>
      <div data-quote-preview><button class="plugin_action" id="quote">引用</button></div>
      <div data-approval-key><button class="plugin_action" id="approve">允许</button></div>
    </div></article>
  </main>`)
  const { document } = window
  const adapter = createConversationControlAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const kind = id => document.getElementById(id).getAttribute(CONVERSATION_CONTROL_ATTRIBUTE)
  assert.equal(kind('copy'), 'micro')
  assert.equal(kind('file'), 'file')
  assert.equal(kind('quote'), null)
  assert.equal(kind('approve'), 'cta')
  document.querySelector('[data-clock]').setAttribute('role', 'dialog')
  await Promise.resolve()
  assert.equal(kind('copy'), 'cta')
  document.querySelector('[data-clock]').removeAttribute('role')
  document.querySelector('[data-approval-key]').append(document.getElementById('copy'))
  await Promise.resolve()
  assert.equal(kind('copy'), 'cta')
})

test('unrelated body portals avoid a document scan while a wrapped modal is still detected and released', async t => {
  const { window } = new JSDOM('<main data-prts-region="operation"></main>', { pretendToBeVisual: true })
  const { document } = window
  const adapter = createConversationControlAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const queries = t.mock.method(document, 'querySelectorAll')
  const modalScans = () => queries.mock.calls.filter(call => call.arguments[0].includes('dialog[open]')).length
  document.body.insertAdjacentHTML('beforeend', '<section><div role="tooltip">提示</div></section>')
  await Promise.resolve()
  assert.equal(modalScans(), 0)
  document.body.insertAdjacentHTML('beforeend', '<section><div role="dialog" aria-modal="true"></div></section>')
  await Promise.resolve()
  assert.equal(modalScans(), 1)
  document.body.lastElementChild.remove()
  await Promise.resolve()
  assert.equal(modalScans(), 2)
})

test('copy controls keep their classification from submission echo to durable message', async () => {
  const dom = new JSDOM(`<main data-prts-region="operation">
    <div class="host_userRow" data-submission-echo><button id="copy">复制</button></div>
    <div class="host_userRow" data-pending-steering><button id="steer">复制</button></div>
    <li data-submission-echo><button id="queue">删除排队项</button></li>
  </main>`, { pretendToBeVisual: true })
  const {document} = dom.window
  const adapter = createConversationControlAdapter({document, window:dom.window})
  adapter.start()
  const copy = document.querySelector('#copy'), row = copy.parentElement
  assert.equal(copy.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(document.querySelector('#steer').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(document.querySelector('#queue').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  row.removeAttribute('data-submission-echo')
  row.setAttribute('data-chat-flow-kind','user')
  await flush(dom.window)
  assert.equal(copy.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  adapter.dispose();dom.window.close()
})

test('leaves editable and sent quote controls outside generic conversation decoration', async () => {
  const dom = new JSDOM('<body><main data-prts-region="operation"><article data-chat-flow-kind="user"><span data-quote-preview><button type="button">引用操作</button></span><button data-copy>复制</button></article><div data-composer-card><span data-composer-quote><button type="button">移除引用</button></span></div></main></body>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createConversationControlAdapter({ document, window: dom.window })
  adapter.start()
  assert.equal(document.querySelector('[data-copy]').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(document.querySelector('[data-quote-preview] button').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(document.querySelector('[data-composer-quote] button').hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  document.querySelector('[data-quote-preview]').insertAdjacentHTML('beforeend', '<button type="button">新增</button>')
  await flush(dom.window)
  assert.equal(document.querySelector('[data-quote-preview] [data-prts-conversation-control]'), null)
  adapter.dispose()
  dom.window.close()
})


test('does not rewrite stable control markers while still reclassifying changed owners', async () => {
  const dom = new JSDOM('<body><main data-prts-region="operation"><article data-chat-flow-kind="assistant-step"><button><span>Copy</span></button></article></main></body>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createConversationControlAdapter({ document, window: dom.window })
  adapter.start()
  const button = document.querySelector('article button')
  const markerWrites = []
  const observer = new dom.window.MutationObserver(records => markerWrites.push(...records))
  observer.observe(button, { attributes: true, attributeFilter: [CONVERSATION_CONTROL_ATTRIBUTE] })
  document.querySelector('article span').className = 'host_updatedIcon'
  button.className = 'host_action'
  await flush(dom.window)
  adapter.start()
  await flush(dom.window)
  assert.equal(button.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(markerWrites.length, 0)
  document.querySelector('article').setAttribute('data-approval-key', 'approval-test')
  await flush(dom.window)
  assert.equal(button.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'cta')
  assert.equal(markerWrites.length, 1)
  document.querySelector('article').removeAttribute('data-approval-key')
  await flush(dom.window)
  assert.equal(button.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(markerWrites.length, 2)
  adapter.dispose()
  await flush(dom.window)
  assert.equal(button.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(markerWrites.length, 3)
  observer.disconnect()
  dom.window.close()
})
