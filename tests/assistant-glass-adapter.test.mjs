import assert from 'node:assert/strict'
import test from 'node:test'
import { createDom, manualFrames } from './helpers/dom.mjs'

import {
  ASSISTANT_STATE_ATTRIBUTE,
  ASSISTANT_AVATAR_PROPERTY,
  ASSISTANT_SURFACE_ATTRIBUTE,
  createAssistantGlassAdapter,
  resolveAssistantSurface,
} from '../src/client/assistant-glass-adapter.js'

function domWith(body, readCost = 0) {
  const { window } = createDom(`<!doctype html><html><body><main data-prts-region="operation">${body}</main></body></html>`)
  const { frames, advance } = manualFrames(window, readCost)
  return {
    window, frames, advance,
    async flush() {
      // Deliver MutationObserver records, then run one animation frame.
      await Promise.resolve()
      advance()
      await Promise.resolve()
    },
  }
}

test('crosses the rc.7 display-contents slot and marks the real assistant body', () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div data-slot="conversation.chat.node" style="display: contents">
        <div class="Sxvs8a_root"><div class="Sxvs8a_body"><p>真实回复</p></div></div>
      </div>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const slot = step.querySelector('[data-slot="conversation.chat.node"]')
  const body = step.querySelector('.Sxvs8a_body')

  assert.equal(resolveAssistantSurface(step), body)

  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'body')
  assert.equal(slot.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  assert.equal(step.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  adapter.dispose()
})

test('resolves native message seats and groups avatars without searching Markdown or joining the reply', async t => {
  const reply = content => `<div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
    <div data-slot="conversation.chat.node" data-plugin="@deepseek-ai/dsh-client-ui-chat">
      <div class="native_root"><div class="native_body"><div class="native_markdown">${content}</div></div></div>
    </div>
  </div>`
  const { window, flush } = domWith(reply('  \n') + reply('<img>') + reply('<p>首段</p>' + '<p>正文</p>'.repeat(500)))
  const { document } = window
  const steps = [...document.querySelectorAll('[data-chat-flow-kind]')]
  const bodies = [...document.querySelectorAll('.native_body')]
  const queries = steps.map(step => t.mock.method(step, 'querySelectorAll'))
  const reads = bodies.map(body => t.mock.getter(body, 'textContent'))
  const adapter = createAssistantGlassAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const hidden = () => steps.map(step => step.hasAttribute('data-prts-avatar-hidden'))
  assert.deepEqual(hidden(), [true, false, true])
  assert.ok(bodies.every(body => body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE) === 'body'))
  bodies[1].firstElementChild.replaceChildren()
  await flush()
  assert.deepEqual(hidden(), [true, true, false])
  bodies[0].firstElementChild.firstChild.data = '开始'
  await flush()
  assert.deepEqual(hidden(), [false, true, true])
  assert.equal(queries.reduce((n, query) => n + query.mock.callCount(), 0), 0)
  assert.equal(reads.reduce((n, read) => n + read.mock.callCount(), 0), 0)
})

for (const className of ['_markdown_fixture_5', 'fixture_markdown']) {
  test(`recognizes ${className} Markdown roots without legacy content attributes`, () => {
    const dom = domWith(`
      <div data-chat-flow-kind="assistant-step">
        <div class="decoration_body">装饰内容</div>
        <div class="reply_body"><div class="${className}"><p>真实回复</p></div></div>
      </div>
    `)
    const step = dom.window.document.querySelector('[data-chat-flow-kind="assistant-step"]')
    assert.equal(resolveAssistantSurface(step), step.querySelector('.reply_body'))
  })
}

test('leaves 0.1.7 reasoning fragments native and marks only the answer', async () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step" data-chat-group-part="reasoning">
      <div class="fixture_body"><div data-markdown>推理过程</div></div>
    </div>
    <div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
      <div class="fixture_body"><div data-markdown>最终回答</div></div>
    </div>
  `)
  const { document } = dom.window
  const [reasoning, response] = document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  assert.equal(reasoning.querySelector('.fixture_body').hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  assert.equal(response.querySelector('.fixture_body').getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')

  response.setAttribute('data-chat-group-part', 'reasoning')
  await dom.flush()
  assert.equal(response.querySelector('.fixture_body').hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)

  reasoning.setAttribute('data-chat-group-part', 'response')
  await dom.flush()
  assert.equal(reasoning.querySelector('.fixture_body').getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  adapter.dispose()
})

test('marks the newest screenful before yielding an older history backlog', () => {
  const turns = Array.from({ length: 96 }, (_, index) =>
    '\n    <div data-chat-flow-kind="assistant-step" data-index="' + index + '">' +
    '\n      <div class="fixture_root"><div class="fixture_body"><div data-markdown>回复 ' + index + '</div></div></div>' +
    '\n    </div>'
  ).join('')
  const dom = domWith(turns, 5)
  const { document } = dom.window

  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const steps = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')]

  for (const step of steps.slice(-12)) {
    assert.equal(step.querySelector('.fixture_body').getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  }
  assert.equal(steps[0].querySelector('.fixture_body').hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  assert.equal(dom.frames.size, 1)
  adapter.dispose()
})

test('marks a streamed assistant body added after startup', async () => {
  const dom = domWith('<div data-chat-flow-kind="assistant-step"></div>')
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'unresolved')

  const root = document.createElement('div')
  root.className = 'Sxvs8a_root'
  root.innerHTML = '<div class="Sxvs8a_body"><p>流式回复</p></div>'
  step.append(root)
  await dom.flush()

  const body = root.firstElementChild
  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'body')
  adapter.dispose()
})

test('keeps a resolved body stable while streamed content grows inside it', async () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div class="Sxvs8a_root"><div class="Sxvs8a_body"><div data-markdown>开始</div></div></div>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const body = step.querySelector('.Sxvs8a_body')
  const elementPrototype = dom.window.Element.prototype
  const nativeQuerySelectorAll = elementPrototype.querySelectorAll
  let fullStepScans = 0
  elementPrototype.querySelectorAll = function (selector) {
    if (this === step) fullStepScans += 1
    return nativeQuerySelectorAll.call(this, selector)
  }
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  fullStepScans = 0

  for (let index = 0; index < 40; index += 1) {
    body.firstElementChild.append(document.createElement('span'))
  }
  await dom.flush()

  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(fullStepScans, 0, 'streamed descendants must not invalidate an already resolved body')
  adapter.dispose()
  elementPrototype.querySelectorAll = nativeQuerySelectorAll
})

test('uses the first content root as a safe fallback and never marks the full row', () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <section class="future_runtime_content"><p>未来版本回复</p></section>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const root = step.firstElementChild
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  assert.equal(root.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'root')
  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'root')
  assert.equal(step.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  adapter.dispose()
})

test('moves a stale marker when the runtime replaces an assistant body', async () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div class="Sxvs8a_root"><div class="Sxvs8a_body">第一版</div></div>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const oldBody = step.querySelector('[class$="_body"]')

  oldBody.replaceWith(Object.assign(document.createElement('div'), {
    className: 'Sxvs8a_body',
    textContent: '第二版',
  }))
  await dom.flush()

  assert.equal(oldBody.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  assert.equal(step.querySelector('[class$="_body"]').getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  adapter.dispose()
})

test('reclassifies a stable surface when its own identity attributes change', async () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div class="Sxvs8a_root"><div class="Sxvs8a_body"><div data-markdown>回复</div></div></div>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const body = step.querySelector('.Sxvs8a_body')
  const markdown = body.firstElementChild
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  body.className = 'future_runtime_wrapper'
  await dom.flush()

  assert.equal(body.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  assert.equal(markdown.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'body')
  adapter.dispose()
})

test('mounts the assistant avatar image as a scoped CSS resource and restores the host value', () => {
  const dom = domWith('<div data-chat-flow-kind="assistant-step"><div class="fixture_body">回复</div></div>')
  const { document } = dom.window
  const root = document.documentElement
  root.style.setProperty(ASSISTANT_AVATAR_PROPERTY, 'url("host-avatar.png")')
  const adapter = createAssistantGlassAdapter({
    document,
    window: dom.window,
    avatarImage: 'data:image/png;base64,PRTS',
  })

  adapter.start()
  assert.equal(
    root.style.getPropertyValue(ASSISTANT_AVATAR_PROPERTY),
    'url("data:image/png;base64,PRTS")',
  )

  adapter.dispose()
  assert.equal(root.style.getPropertyValue(ASSISTANT_AVATAR_PROPERTY), 'url("host-avatar.png")')
})

test('dispose removes every owned assistant marker', () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div class="Sxvs8a_root"><div class="Sxvs8a_body">回复</div></div>
    </div>
  `)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  adapter.dispose()

  assert.equal(document.querySelector(`[${ASSISTANT_SURFACE_ATTRIBUTE}]`), null)
  assert.equal(document.querySelector(`[${ASSISTANT_STATE_ATTRIBUTE}]`), null)
})

test('ignores a leading scroll sentinel and completion toolbar around a multi-class body', () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <span data-slot="conversation.scroll.sentinel"></span>
      <div data-slot="conversation.chat.node" style="display: contents">
        <div class="Sxvs8a_root">
          <div class="Sxvs8a_body completed hydrated"><div data-markdown><p>联网结果</p></div></div>
          <div class="Sxvs8a_toolbar" role="toolbar"><button>复制</button></div>
        </div>
      </div>
    </div>
  `)
  const { document } = dom.window
  const step = document.querySelector('[data-chat-flow-kind="assistant-step"]')
  const body = step.querySelector('.Sxvs8a_body')
  const toolbar = step.querySelector('[role="toolbar"]')
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()

  assert.equal(resolveAssistantSurface(step), body)
  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(toolbar.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)
  adapter.dispose()
})

test('restores the same glass surface after a virtualized final reply is removed and reinserted', async () => {
  const dom = domWith(`
    <div id="flow">
      <div data-chat-flow-kind="assistant-step">
        <div class="Sxvs8a_root">
          <div class="Sxvs8a_body hydrated"><div data-markdown>最后一条回复</div></div>
          <div data-slot="conversation.actions"></div>
        </div>
      </div>
    </div>
  `)
  const { document } = dom.window
  const flow = document.querySelector('#flow')
  const step = flow.firstElementChild
  const body = step.querySelector('.Sxvs8a_body')
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')

  step.remove()
  await dom.flush()
  assert.equal(body.hasAttribute(ASSISTANT_SURFACE_ATTRIBUTE), false)

  flow.append(step)
  body.classList.add('completed')
  step.prepend(Object.assign(document.createElement('span'), { className: 'viewport_sentinel' }))
  await dom.flush()

  assert.equal(body.getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'body')
  adapter.dispose()
})

test('Baker avatars follow the first unfolded response per turn and restore after folding, paging and interleaved input', async () => {
  const reply=(id,turn,attrs='')=>`<div id="${id}" data-chat-flow-kind="assistant-step" data-chat-turn="${turn}" ${attrs}><div class="host_body"><p>${id}</p></div></div>`
  const dom=domWith(`<div data-conversation-scroll><div data-chat-flow-kind="user"></div>
    ${reply('reasoning',1,'data-chat-group-part="reasoning"')}
    <section id="process">${reply('first',1,'data-turn-process-member="true"')}${reply('second',1,'data-turn-process-member="true"')}</section>
    ${reply('answer',1,'data-turn-process-answer="true"')}<div data-chat-flow-kind="user"></div>${reply('next',2)}
    </div>`)
  const {document}=dom.window
  const adapter=createAssistantGlassAdapter({document,window:dom.window})
  const shown=id=>!document.getElementById(id).hasAttribute('data-prts-avatar-hidden')
  adapter.start()
  assert.equal(shown('reasoning'),false)
  assert.equal(shown('first'),true)
  assert.equal(shown('second'),false)
  assert.equal(shown('answer'),false)
  assert.equal(shown('next'),true)
  const process=document.getElementById('process')
  process.setAttribute('hidden','until-found');await dom.flush()
  assert.equal(shown('first'),false)
  assert.equal(shown('answer'),true)
  process.removeAttribute('hidden');await dom.flush()
  assert.equal(shown('first'),true)
  assert.equal(shown('answer'),false)
  document.getElementById('first').setAttribute('data-turn-process-hidden','true');await dom.flush()
  assert.equal(shown('second'),true)
  const second=document.getElementById('second');second.remove();await dom.flush()
  assert.equal(shown('answer'),true)
  process.append(second);await dom.flush()
  assert.equal(shown('second'),true)
  assert.equal(shown('answer'),false)
  document.getElementById('answer').insertAdjacentHTML('beforebegin','<div data-chat-flow-kind="steering">补充要求</div>')
  await dom.flush()
  assert.equal(shown('answer'),true)
  adapter.start({groupAvatars:false})
  assert.equal(shown('first'),true)
  assert.equal(shown('second'),true)
  adapter.start({groupAvatars:true})
  assert.equal(shown('first'),false)
  assert.equal(shown('second'),true)
  adapter.dispose()
  assert.equal(document.querySelectorAll('[data-prts-avatar-hidden]').length,0)
  dom.window.close()
})

test('an empty streaming step does not consume the avatar before it has content', async()=>{
  const dom=domWith('<div id="empty" data-turn-process-member="true" data-chat-flow-kind="assistant-step" data-chat-turn="1"><div class="host_body"></div></div><div id="answer" data-turn-process-member="true" data-chat-flow-kind="assistant-step" data-chat-turn="1"><div class="host_body">正文</div></div>')
  const {document}=dom.window
  const adapter=createAssistantGlassAdapter({document,window:dom.window});adapter.start()
  assert.equal(document.querySelector('#answer').hasAttribute('data-prts-avatar-hidden'),false)
  const text=document.createTextNode('')
  document.querySelector('#empty .host_body').append(text);await dom.flush()
  text.data='开始回复';await dom.flush()
  assert.equal(document.querySelector('#empty').hasAttribute('data-prts-avatar-hidden'),false)
  assert.equal(document.querySelector('#answer').hasAttribute('data-prts-avatar-hidden'),true)
  adapter.dispose();dom.window.close()
})

test('reveals only a previously streaming response and cancels animations on disable', async () => {
  const dom = domWith('<div data-chat-flow-kind="assistant-step"><div data-streaming><div class="test_body"><p data-markdown>正文</p></div></div></div>')
  const {document} = dom.window
  const calls = []
  dom.window.Element.prototype.animate = function (frames, options) {
    const record = { frames, options, cancelled: false, finished: new Promise(()=>{}), cancel(){this.cancelled=true} }
    calls.push(record);return record
  }
  const body = document.querySelector('.test_body')
  body.getBoundingClientRect = () => ({width:320,height:140})
  const adapter = createAssistantGlassAdapter({document,window:dom.window})
  adapter.start({loading:true})
  assert.equal(calls.length,0)
  document.querySelector('[data-streaming]').removeAttribute('data-streaming')
  await dom.flush()
  assert.equal(calls.length,2)
  assert.equal(calls[0].frames[1].height,'140px')
  adapter.start({loading:false})
  assert.ok(calls.every(call=>call.cancelled))
  adapter.dispose();dom.window.close()
})

function avatarReply(id, attributes = '') {
  return `<div id="${id}" data-chat-flow-kind="assistant-step" ${attributes}><div class="host_body"><p>${id}</p></div></div>`
}

function visibleAvatarIds(document) {
  return [...document.querySelectorAll(':is([data-chat-flow-kind="assistant-step"], [data-message-role="assistant"]):not([data-prts-avatar-hidden])')].map(node => node.id)
}

test('default all-replies groups every visible response including the final answer without turn metadata', () => {
  const dom = domWith(`<div data-conversation-scroll><div data-chat-flow-kind="user"></div>${Array.from({length:5}, (_, index) => avatarReply(`reply-${index}`)).join('')}<div data-chat-flow-kind="user"></div>${avatarReply('next-first', 'data-chat-turn="1"')}${avatarReply('next-final', 'data-chat-turn="99"')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['reply-0', 'next-first'])
  adapter.start({groupAvatars:false})
  assert.equal(document.querySelectorAll('[data-prts-avatar-hidden]').length, 0)
  adapter.start({groupAvatars:true})
  assert.deepEqual(visibleAvatarIds(document), ['reply-0', 'next-first'])
  adapter.dispose()
  dom.window.close()
})

test('hidden input boundaries do not split a turn but visible steering starts a new avatar group', () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}<div hidden><div data-chat-flow-kind="user"></div></div>${avatarReply('after-hidden')}<div data-turn-process-hidden="true"><div data-chat-flow-kind="steering"></div></div>${avatarReply('after-process-hidden')}<div data-chat-flow-kind="steering"></div>${avatarReply('steered-first')}${avatarReply('steered-final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['first', 'steered-first'])
  adapter.dispose()
  dom.window.close()
})

for (const marker of ['data-turn-trigger', 'data-chat-flow-kind="turn-trigger"']) {
  test(`execution requests start avatar groups and update when mounted, hidden or reclassified (${marker})`, async () => {
    const dom = domWith(`<div data-conversation-scroll>${avatarReply('previous-first')}${avatarReply('previous-final')}<section id="request" ${marker}><button aria-expanded="false">收到执行请求</button></section>${avatarReply('request-first')}${avatarReply('request-final')}<section ${marker}></section>${avatarReply('second-first')}${avatarReply('second-final')}</div>`)
    const { document } = dom.window
    const adapter = createAssistantGlassAdapter({ document, window: dom.window })
    adapter.start()
    const expected = ['previous-first', 'request-first', 'second-first']
    assert.deepEqual(visibleAvatarIds(document), expected)
    const boundary = document.getElementById('request')
    const scans = trackAvatarScans(document)
    boundary.firstElementChild.setAttribute('aria-expanded', 'true')
    boundary.insertAdjacentHTML('beforeend', '<div><p>请求正文</p></div>')
    await dom.flush()
    boundary.lastElementChild.remove()
    await dom.flush()
    assert.equal(scans(), 0, 'request disclosure must not regroup avatars')
    boundary.setAttribute('hidden', '')
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), ['previous-first', 'second-first'])
    boundary.removeAttribute('hidden')
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), expected)
    const attribute = marker.startsWith('data-turn-trigger') ? 'data-turn-trigger' : 'data-chat-flow-kind'
    boundary.removeAttribute(attribute)
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), ['previous-first', 'second-first'])
    boundary.setAttribute(attribute, attribute === 'data-turn-trigger' ? '' : 'turn-trigger')
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), expected)
    boundary.remove()
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), ['previous-first', 'second-first'])
    document.getElementById('request-first').before(boundary)
    await dom.flush()
    assert.deepEqual(visibleAvatarIds(document), expected)
    adapter.dispose()
    assert.equal(document.querySelectorAll('[data-prts-avatar-hidden]').length, 0)
    dom.window.close()
  })
}

test('avatar groups remain independent across simultaneous conversation scroll scopes', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('left-first')}${avatarReply('left-final')}<div data-chat-flow-kind="user"></div>${avatarReply('left-next')}</div><div data-conversation-scroll>${avatarReply('right-first')}${avatarReply('right-final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['left-first', 'left-next', 'right-first'])
  document.getElementById('right-first').setAttribute('hidden', '')
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['left-first', 'left-next', 'right-final'])
  adapter.dispose()
  dom.window.close()
})

test('history prepending and virtualized removal move a partial turn avatar without duplicates', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('loaded-first')}${avatarReply('loaded-final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  const scope = document.querySelector('[data-conversation-scroll]')
  scope.insertAdjacentHTML('afterbegin', avatarReply('older-first'))
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['older-first'])
  const older = document.getElementById('older-first')
  older.remove()
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['loaded-first'])
  assert.equal(older.hasAttribute('data-prts-avatar-hidden'), false)
  scope.prepend(older)
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['older-first'])
  adapter.dispose()
  dom.window.close()
})

test('legacy message-role rows and nested aliases share the same avatar grouping', async () => {
  const dom = domWith(`<div data-conversation-scroll><div data-message-role="user"></div><div id="legacy-first" data-message-role="assistant"><div class="host_body">旧正文</div></div>${avatarReply('native-final')}<div data-message-role="user"></div><div id="dual-first" data-message-role="assistant">${avatarReply('nested-alias')}</div>${avatarReply('dual-final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['legacy-first', 'dual-first'])
  document.getElementById('native-final').removeAttribute('data-chat-flow-kind')
  document.getElementById('native-final').setAttribute('data-message-role', 'assistant')
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['legacy-first', 'dual-first'])
  document.getElementById('native-final').setAttribute('data-message-role', 'user')
  await dom.flush()
  assert.equal(document.getElementById('native-final').hasAttribute('data-prts-avatar-hidden'), false)
  adapter.start({groupAvatars:false})
  assert.equal(document.querySelectorAll('[data-prts-avatar-hidden]').length, 0)
  adapter.dispose()
  dom.window.close()
})

test('empty legacy streaming rows acquire the avatar when their text arrives', async () => {
  const dom = domWith(`<div data-conversation-scroll><div id="legacy-empty" data-message-role="assistant"></div>${avatarReply('answer')}</div>`)
  const {document} = dom.window
  const text = document.createTextNode('')
  document.getElementById('legacy-empty').append(text)
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['answer'])
  text.data = '开始回复'
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['legacy-empty'])
  text.data = ''
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['answer'])
  adapter.dispose()
  dom.window.close()
})

test('clearing a visible native body transfers the avatar and subsequent streaming restores it', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}${avatarReply('final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  const body = document.querySelector('#first .host_body')
  body.replaceChildren()
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['final'])
  body.append(document.createTextNode('重新收到内容'))
  await dom.flush()
  assert.deepEqual(visibleAvatarIds(document), ['first'])
  adapter.dispose()
  dom.window.close()
})

test('reasoning and toolbar-only rows do not consume the avatar while image-only replies do', () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('reasoning', 'data-chat-group-part="reasoning"')}<div id="toolbar" data-chat-flow-kind="assistant-step"><div role="toolbar">复制</div></div><div id="image" data-chat-flow-kind="assistant-step"><div class="host_body"><img alt="" src="about:blank"></div></div>${avatarReply('final')}</div>`)
  const {document} = dom.window
  const adapter = createAssistantGlassAdapter({document, window:dom.window})
  adapter.start()
  assert.deepEqual(visibleAvatarIds(document), ['image'])
  adapter.dispose()
  dom.window.close()
})

function trackAvatarScans(document) {
  const operation = document.querySelector('[data-prts-region="operation"]')
  const original = operation.querySelectorAll
  let scans = 0
  operation.querySelectorAll = function (selector) {
    if (selector.includes('[data-chat-flow-kind="user"]')) scans += 1
    return original.call(this, selector)
  }
  return () => scans
}

test('all-replies tool and reasoning folds never rescan avatar groups', async () => {
  const dom = domWith(`<div data-conversation-scroll><div data-chat-flow-kind="user"></div>${avatarReply('first')}<section id="process"><div data-chat-flow-kind="tool-call"><button aria-expanded="true">工具</button><div id="tool-body">结果</div></div>${avatarReply('reasoning', 'data-chat-group-part="reasoning"')}</section>${avatarReply('final')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  const process = document.getElementById('process')
  const reasoning = document.getElementById('reasoning')
  for (const folded of [true, false, true, false]) {
    process.toggleAttribute('hidden', folded)
    process.setAttribute('data-turn-process-hidden', String(folded))
    process.classList.toggle('collapsing', folded)
    reasoning.toggleAttribute('hidden', folded)
    reasoning.setAttribute('data-turn-process-hidden', String(folded))
    document.getElementById('tool-body').textContent = folded ? '折叠结果' : '展开结果'
    reasoning.querySelector('p').textContent = folded ? '推理折叠' : '推理展开'
    await dom.flush()
  }
  assert.equal(scans(), 0)
  assert.equal(document.getElementById('first').hasAttribute('data-prts-avatar-hidden'), false)
  assert.equal(document.getElementById('final').hasAttribute('data-prts-avatar-hidden'), true)
  adapter.dispose()
  dom.window.close()
})

test('tool-only rows and popup classes do not invalidate avatar grouping', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}<div id="tools" data-chat-flow-kind="tool-call"></div>${avatarReply('final')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  const tools = document.getElementById('tools')
  tools.innerHTML = '<button class="tool-button">工具详情</button><div data-chat-flow-kind="tool-call">子步骤</div>'
  await dom.flush()
  tools.querySelector('button').classList.add('open')
  tools.setAttribute('data-streaming', '')
  document.querySelector('[data-prts-region="operation"]').classList.add('menu-open')
  await dom.flush()
  tools.replaceChildren()
  await dom.flush()
  assert.equal(scans(), 0)
  adapter.dispose()
  dom.window.close()
})

test('final-only reply visibility changes still regroup avatars once per frame', async () => {
  const dom = domWith(`<div data-conversation-scroll><section id="process">${avatarReply('first', 'data-turn-process-member="true"')}${avatarReply('second', 'data-turn-process-member="true"')}</section>${avatarReply('final')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  const process = document.getElementById('process')
  process.setAttribute('hidden', '')
  process.setAttribute('data-turn-process-hidden', 'true')
  await dom.flush()
  assert.equal(scans(), 1)
  assert.equal(document.getElementById('final').hasAttribute('data-prts-avatar-hidden'), false)
  process.removeAttribute('hidden')
  process.removeAttribute('data-turn-process-hidden')
  await dom.flush()
  assert.equal(scans(), 2)
  assert.deepEqual(visibleAvatarIds(document), ['first'])
  adapter.dispose()
  dom.window.close()
})

test('nonempty streaming whitespace does not rescan but clearing the body does', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}${avatarReply('final')}</div>`)
  const { document } = dom.window
  const first = document.getElementById('first')
  const body = first.querySelector('.host_body')
  const whitespace = document.createTextNode(' ')
  body.append(whitespace)
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  whitespace.data = '\n'
  await dom.flush()
  assert.equal(scans(), 0)
  body.replaceChildren()
  await dom.flush()
  assert.equal(scans(), 1)
  assert.equal(document.getElementById('final').hasAttribute('data-prts-avatar-hidden'), false)
  body.innerHTML = '<p>重新收到正文</p>'
  await dom.flush()
  assert.equal(scans(), 2)
  assert.deepEqual(visibleAvatarIds(document), ['first'])
  adapter.dispose()
  dom.window.close()
})

test('input visibility and role changes still invalidate avatar boundaries', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}<div id="boundary" data-chat-flow-kind="user"></div>${avatarReply('next')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  const boundary = document.getElementById('boundary')
  boundary.setAttribute('hidden', '')
  await dom.flush()
  assert.equal(scans(), 1)
  assert.deepEqual(visibleAvatarIds(document), ['first'])
  boundary.removeAttribute('hidden')
  await dom.flush()
  assert.equal(scans(), 2)
  assert.deepEqual(visibleAvatarIds(document), ['first', 'next'])
  boundary.setAttribute('data-chat-flow-kind', 'tool-call')
  await dom.flush()
  assert.equal(scans(), 3)
  assert.deepEqual(visibleAvatarIds(document), ['first'])
  adapter.dispose()
  dom.window.close()
})

test('disabled avatar merging does not scan on folds and catches up when reenabled', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}${avatarReply('final')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start({ groupAvatars: false })
  const scans = trackAvatarScans(document)
  document.getElementById('first').setAttribute('hidden', '')
  await dom.flush()
  assert.equal(scans(), 0)
  adapter.start({ groupAvatars: true })
  assert.equal(scans(), 1)
  assert.equal(document.getElementById('final').hasAttribute('data-prts-avatar-hidden'), false)
  adapter.dispose()
  dom.window.close()
})


test('removing reasoning-only rows releases hidden markers without rescanning replies', async () => {
  const dom = domWith(`<div data-conversation-scroll>${avatarReply('first')}${avatarReply('reasoning', 'data-chat-group-part="reasoning"')}${avatarReply('final')}</div>`)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scans = trackAvatarScans(document)
  const reasoning = document.getElementById('reasoning')
  assert.equal(reasoning.hasAttribute('data-prts-avatar-hidden'), true)
  reasoning.remove()
  await dom.flush()
  assert.equal(scans(), 0)
  assert.equal(reasoning.hasAttribute('data-prts-avatar-hidden'), false)
  assert.equal(document.getElementById('first').hasAttribute('data-prts-avatar-hidden'), false)
  assert.equal(document.getElementById('final').hasAttribute('data-prts-avatar-hidden'), true)
  adapter.dispose()
  dom.window.close()
})

test('marks newly mounted bodies and groups avatars before the next animation frame when within budget', async () => {
  const dom = domWith('<div data-conversation-scroll></div>')
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const scroll = document.querySelector('[data-conversation-scroll]')
  scroll.innerHTML = [1, 2].map(index => `
    <div data-chat-flow-kind="assistant-step" data-chat-group-part="response">
      <div data-slot="conversation.chat.node">
        <div class="fixture_root"><div class="fixture_body"><div data-markdown>回复 ${index}</div></div></div>
      </div>
    </div>
  `).join('')
  await Promise.resolve()

  const steps = [...scroll.querySelectorAll('[data-chat-flow-kind="assistant-step"]')]
  for (const step of steps) {
    assert.equal(step.getAttribute(ASSISTANT_STATE_ATTRIBUTE), 'body')
    assert.equal(step.querySelector('.fixture_body').getAttribute(ASSISTANT_SURFACE_ATTRIBUTE), 'body')
  }
  assert.equal(steps[0].hasAttribute('data-prts-avatar-hidden'), false)
  assert.equal(steps[1].hasAttribute('data-prts-avatar-hidden'), true)
  assert.equal(dom.frames.size, 0)
  adapter.dispose()
})

test('keeps mutation scans bounded and schedules the remaining backlog', async () => {
  const dom = domWith('<div data-conversation-scroll></div>', 5)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start({ groupAvatars: false })
  document.querySelector('[data-conversation-scroll]').innerHTML = Array.from({ length: 96 }, () =>
    '<div data-chat-flow-kind="assistant-step"><div class="fixture_body"><div data-markdown>回答</div></div></div>',
  ).join('')
  await Promise.resolve()

  assert.equal(document.querySelectorAll('[' + ASSISTANT_SURFACE_ATTRIBUTE + ']').length, 1)
  assert.equal(dom.frames.size, 1)
  dom.advance()
  assert.equal(document.querySelectorAll('[' + ASSISTANT_SURFACE_ATTRIBUTE + ']').length, 2)
  assert.equal(dom.frames.size, 1)
  adapter.dispose()
})

test('even cheap scans yield after 64 rows and disposal cancels the remaining frame', async t => {
  const dom = domWith('<div data-conversation-scroll></div>')
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  t.after(() => { adapter.dispose(); dom.window.close() })
  adapter.start({ groupAvatars: false })
  document.querySelector('[data-conversation-scroll]').innerHTML =
    '<div data-chat-flow-kind="assistant-step"><div class="fixture_body"><div data-markdown>回答</div></div></div>'.repeat(129)
  const count = () => document.querySelectorAll('[' + ASSISTANT_SURFACE_ATTRIBUTE + ']').length
  await Promise.resolve()
  assert.equal(count(), 64)
  assert.equal(dom.frames.size, 1)
  dom.advance()
  assert.equal(count(), 128)
  assert.equal(dom.frames.size, 1)
  adapter.dispose()
  assert.equal(dom.frames.size, 0)
  dom.advance()
  assert.equal(count(), 0)
})

test('does not rewrite unchanged surface markers when streaming state changes', async () => {
  const dom = domWith(`
    <div data-chat-flow-kind="assistant-step">
      <div class="fixture_root"><div class="fixture_body"><div data-markdown>回答</div></div></div>
    </div>
  `)
  const { document } = dom.window
  const adapter = createAssistantGlassAdapter({ document, window: dom.window })
  adapter.start()
  const writes = []
  const observer = new dom.window.MutationObserver(records => writes.push(...records))
  observer.observe(document.querySelector('[data-prts-region="operation"]'), {
    subtree: true,
    attributes: true,
    attributeFilter: [ASSISTANT_STATE_ATTRIBUTE, ASSISTANT_SURFACE_ATTRIBUTE],
  })
  const root = document.querySelector('.fixture_root')
  root.setAttribute('data-streaming', '')
  await Promise.resolve()
  root.removeAttribute('data-streaming')
  await dom.flush()

  assert.equal(writes.length, 0)
  observer.disconnect()
  adapter.dispose()
})

test('draft changes do not drain scheduled history work or mask simultaneous embedded replies', async t => {
  const reply = '<div data-chat-flow-kind="assistant-step"><div class="fixture_body"><p>回复</p></div></div>'
  const { window, advance } = domWith(`<section data-conversation-region="chat">${reply.repeat(150)}</section>
    <section data-conversation-region="composer">
      <div data-composer-input></div>
      <div data-conversation-region="chat" data-conversation-variant="embedded"></div>
    </section>`)
  const { document } = window
  const adapter = createAssistantGlassAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const input = document.querySelector('[data-composer-input]')
  const count = () => document.querySelectorAll('[data-prts-ai-surface]').length
  const before = count()
  assert.ok(before > 0 && before < 150)
  input.innerHTML = '<p>ni</p>'
  await Promise.resolve()
  assert.equal(count(), before)
  advance()
  advance()
  assert.equal(count(), 150)
  input.firstChild.firstChild.data = '你好'
  const embedded = document.querySelector('[data-conversation-variant="embedded"]')
  embedded.innerHTML = reply
  await Promise.resolve()
  assert.equal(count(), 151)
  assert.ok(embedded.querySelector('[data-prts-ai-surface]'))
})
