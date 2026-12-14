import assert from 'node:assert/strict'
import test from 'node:test'
import { createDom } from './helpers/dom.mjs'
import { createConversationControlAdapter, CONVERSATION_CONTROL_ATTRIBUTE } from '../src/client/conversation-control-adapter.js'
import { createToBottomAdapter, TO_BOTTOM_ATTRIBUTE } from '../src/client/to-bottom-adapter.js'

const fixture = '<main data-prts-region="operation"></main><aside></aside>'
const row = '<article data-message-role="assistant"><button class="host_toBottom">移动</button></article>'
for (const [factory, attribute] of [
  [createConversationControlAdapter, CONVERSATION_CONTROL_ATTRIBUTE],
  [createToBottomAdapter, TO_BOTTOM_ATTRIBUTE],
]) {
  function setup(t, count) {
    const { window } = createDom(fixture, { pretendToBeVisual: false })
    const { document } = window
    const root = document.querySelector('main')
    root.innerHTML = row.repeat(count)
    const adapter = factory({ document, window })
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
}
