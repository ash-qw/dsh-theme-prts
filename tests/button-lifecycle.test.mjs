import assert from 'node:assert/strict'
import test from 'node:test'
import { createDom } from './helpers/dom.mjs'
import { createConversationControlAdapter, CONVERSATION_CONTROL_ATTRIBUTE } from '../src/client/conversation-control-adapter.js'
import { TO_BOTTOM_ATTRIBUTE } from '../src/client/to-bottom-adapter.js'

const fixture = '<main data-prts-region="operation"></main><aside></aside>'
const row = '<article data-message-role="assistant"><button class="host_toBottom">移动</button></article>'
for (const attribute of [CONVERSATION_CONTROL_ATTRIBUTE, TO_BOTTOM_ATTRIBUTE]) {
  function setup(t, count) {
    const { window } = createDom(fixture, { pretendToBeVisual: false })
    const { document } = window
    const root = document.querySelector('main')
    root.innerHTML = row.repeat(count)
    const adapter = createConversationControlAdapter({ document, window })
    t.after(() => { adapter.dispose(); window.close() })
    adapter.start()
    const buttons = [...root.querySelectorAll('button')]
    assert.ok(buttons.every(button => button.hasAttribute(attribute)))
    return { window, document, root, buttons, adapter }
  }
  test(attribute + ' bounds batch removal work and follows reparented buttons', async t => {
    const { window, document, root, buttons } = setup(t, 160)
    const [outside, moved] = buttons
    const contains = window.Node.prototype.contains
    let comparisons = 0
    window.Node.prototype.contains = function(node) {
      comparisons++
      return contains.call(this, node)
    }
    const approval = document.createElement('section')
    approval.setAttribute('data-approval-key', 'approval')
    root.replaceChildren(approval)
    document.querySelector('aside').append(outside)
    approval.append(moved)
    await Promise.resolve()
    window.Node.prototype.contains = contains
    assert.ok(buttons.every(button => button === moved || !button.hasAttribute(attribute)))
    assert.equal(moved.getAttribute(attribute), attribute === TO_BOTTOM_ATTRIBUTE ? '' : 'cta')
    // Keep the complexity check independent of machine speed and CI load.
    assert.ok(comparisons <= 4 * buttons.length, `${comparisons} contains checks for ${buttons.length} buttons`)
  })
  test(attribute + ' avoids repeated scans while still rebinding after a host remount', async t => {
    const { document, root, buttons, adapter } = setup(t, 2)
    const query = root.querySelectorAll.bind(root)
    let fullScans = 0
    root.querySelectorAll = selector => { fullScans++; return query(selector) }
    adapter.start()
    assert.equal(fullScans, 0)
    const replacement = root.cloneNode(false)
    replacement.innerHTML = row
    root.replaceWith(replacement)
    adapter.start()
    assert.ok(buttons.every(button => !button.hasAttribute(attribute)))
    replacement.insertAdjacentHTML('beforeend', row)
    await Promise.resolve()
    assert.equal(document.querySelectorAll('main [' + attribute + ']').length, 2)
  })
  test(attribute + ' releases a button moved out of a detached row before observer delivery', async t => {
    const { document, root, buttons } = setup(t, 8)
    const [outside] = buttons
    root.firstElementChild.remove()
    document.querySelector('aside').append(outside)
    await Promise.resolve()
    assert.ok(!outside.hasAttribute(attribute))
    assert.ok(buttons.slice(1).every(button => button.hasAttribute(attribute)))
  })
}

test('one subtree walk updates both markers and releases them independently', async t => {
  const { window } = createDom(fixture, { pretendToBeVisual: false })
  const { document } = window
  const adapter = createConversationControlAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const group = document.createElement('section')
  group.innerHTML = row
  const button = group.querySelector('button')
  const query = group.querySelectorAll.bind(group)
  let walks = 0
  group.querySelectorAll = selector => { if (selector === 'button') walks++; return query(selector) }
  document.querySelector('main').append(group)
  await Promise.resolve()
  assert.equal(walks, 1)
  assert.equal(button.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.ok(button.hasAttribute(TO_BOTTOM_ATTRIBUTE))
  button.className = 'host_toolbar'
  await Promise.resolve()
  assert.ok(!button.hasAttribute(TO_BOTTOM_ATTRIBUTE))
  assert.equal(button.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  button.className = 'host_toBottom visible'
  group.firstElementChild.removeAttribute('data-message-role')
  await Promise.resolve()
  assert.ok(button.hasAttribute(TO_BOTTOM_ATTRIBUTE))
  assert.ok(!button.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE))
})

test('replacing streaming markup only checks the affected buttons in a long history', async t => {
  const { window } = createDom(fixture, { pretendToBeVisual: false })
  const { document } = window
  const root = document.querySelector('main')
  root.innerHTML = row.repeat(160) + `<article data-chat-flow-kind="assistant-step">
    <div data-streaming><pre><span>partial</span><button>copy</button></pre></div>
  </article>`
  const adapter = createConversationControlAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const stream = root.querySelector('[data-streaming]')
  const previous = stream.querySelector('button')
  const contains = t.mock.method(root, 'contains')
  stream.innerHTML = '<p><strong>done</strong></p><button>copy</button>'
  await Promise.resolve()
  assert.equal(previous.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.equal(stream.querySelector('button').getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.ok(contains.mock.callCount() <= 2, `checked ${contains.mock.callCount()} buttons`)
})

test('composer removals only check affected controls and keep same-batch moves live', async t => {
  const { window } = createDom(fixture, { pretendToBeVisual: false })
  const { document } = window
  const root = document.querySelector('main')
  root.innerHTML = row.repeat(160) + `<section data-conversation-region="composer">
    <div data-composer-input><p><br></p></div><span data-composer-placeholder></span>
    <div data-approval-key><button>允许</button><button>拒绝</button></div>
  </section>`
  const adapter = createConversationControlAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.start()
  const [moved, removed] = root.querySelectorAll('section button')
  assert.equal(removed.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'cta')
  const contains = t.mock.method(root, 'contains')
  root.querySelector('[data-composer-input]').innerHTML = '<p><span>ni</span></p>'
  root.querySelector('[data-composer-placeholder]').remove()
  await Promise.resolve()
  assert.equal(contains.mock.callCount(), 0)
  root.querySelector('[data-approval-key]').remove()
  root.querySelector('article').append(moved)
  await Promise.resolve()
  assert.equal(moved.getAttribute(CONVERSATION_CONTROL_ATTRIBUTE), 'micro')
  assert.equal(removed.hasAttribute(CONVERSATION_CONTROL_ATTRIBUTE), false)
  assert.ok(contains.mock.callCount() <= 2)
})
