import assert from 'node:assert/strict'
import test from 'node:test'
import { createConversationControlAdapter } from '../src/client/conversation-control-adapter.js'
import { editorDom, manualFrames } from './helpers/dom.mjs'

function setup(t, reduced = false) {
  const dom = editorDom(t, `<main data-prts-region="operation"><article data-message-role="assistant">
    <button id="first">复制</button><button id="second">重试</button>
    <div data-presented-file><button class="host_cardPreview">预览</button>
      <button id="open">打开</button><button disabled>禁用</button></div>
    <div data-composer-quote><button id="quote">引用</button></div>
    </article></main>`)
  const { window, document, get, pointer } = dom
  let resize, hit
  const { frames, advance } = manualFrames(window)
  const observed = new Set()
  window.matchMedia = query => ({ matches: query.includes('pointer:fine') || reduced })
  window.ResizeObserver = class {
    constructor(fn) { resize = fn }
    observe(node) { observed.add(node) }
    disconnect() { observed.clear() }
  }
  document.elementFromPoint = () => hit
  const measure = (node, left, width = 40, height = 32) => {
    node.getBoundingClientRect = () => ({ left, top: 100, right: left + width, bottom: 100 + height, width, height })
  }
  const a = get('#first'), b = get('#second'), card = get('[data-presented-file]')
  measure(a, 200)
  measure(b, 250)
  measure(card, 400, 320, 120)
  measure(get('#open'), 660)
  const adapter = createConversationControlAdapter({ window, document })
  adapter.start()
  dom.onCleanup(() => adapter.dispose())
  const frame = get('[data-prts-body-target-frame]')
  const x = () => parseFloat(frame.firstElementChild.style.transform.slice('translate3d('.length))
  const move = node => {
    hit = node
    pointer(node, 'move', { clientX: node.getBoundingClientRect().left + 20, clientY: 116 })
  }
  const hover = node => { move(node); advance(16); advance(16); advance(450) }
  return { ...dom, advance, frames, resize, observed, measure, move, hover, x, a, b, card, adapter, frame, setHit: node => { hit = node } }
}

test('pointer bursts are coalesced, nearby controls keep a continuous frame, and movement cannot restart its fade', t => {
  const { a, b, frame, move, frames, advance, document, x } = setup(t)
  move(b); move(a); move(a)
  assert.equal(frames.size, 1)
  advance(16); advance(16); advance(240)
  assert.equal(x(), 195)
  assert.equal(frame.style.opacity, '1')
  assert.equal(frames.size, 0)
  move(b); advance(16); advance(16); advance(16)
  assert.ok(x() > 195 && x() < 245)
  assert.equal(frame.style.opacity, '1')
  advance(400)
  assert.equal(x(), 245)
  assert.equal(frames.size, 0)
  move(document.body); advance(16); advance(16)
  for (let i = 0; i < 16; i++) { move(document.body); advance(16) }
  assert.equal(frame.style.opacity, '0')
  assert.equal(frames.size, 0)
})

test('fast press and release finish in order and cancellation removes the frame and queued input', t => {
  const { a, b, frame, move, hover, pointer, frames, advance, x, adapter, get } = setup(t)
  hover(a)
  pointer(a, 'down', {})
  pointer(a, 'up', {})
  advance(16); advance(100)
  assert.equal(x(), 197)
  assert.ok(frame.hasAttribute('data-pressed'))
  advance(16); advance(140)
  assert.equal(x(), 195)
  assert.equal(frame.hasAttribute('data-pressed'), false)
  move(b)
  pointer(a, 'cancel', {})
  assert.equal(frame.style.opacity, '0')
  assert.equal(frames.size, 0)
  assert.equal(get('[data-prts-corner-target]'), null)
  hover(b)
  move(a)
  adapter.dispose()
  assert.equal(frames.size, 0)
  assert.equal(get('[data-prts-corner-target]'), null)
  assert.equal(frame.isConnected, false)
})

test('card preview follows the whole card, nested actions win and disabled and quoted actions have no frame', t => {
  const { get, hover, card, frame, x, document, key, advance } = setup(t, true)
  hover(get('.host_cardPreview'))
  assert.equal(get('[data-prts-corner-target]'), card)
  assert.equal(x(), 395)
  assert.equal(Number(frame.style.getPropertyValue('--prts-arm-scale')), 12 / 7)
  const open = get('#open')
  hover(open)
  assert.equal(get('[data-prts-corner-target]'), open)
  assert.equal(x(), 655)
  for (const node of [get(':disabled'), get('#quote'), document.body]) {
    hover(node)
    assert.equal(get('[data-prts-corner-target]'), null)
    assert.equal(frame.style.opacity, '0')
  }
  open.focus()
  key(open, 'Enter')
  advance(16)
  assert.equal(x(), 657)
  open.dispatchEvent(new document.defaultView.KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  advance(16)
  assert.equal(x(), 655)
  open.blur()
  advance(16)
  assert.equal(frame.style.opacity, '0')
})

test('resizing and scrolling track the latest target and opening a modal clears background feedback', async t => {
  const { a, b, window, document, frame, get, hover, measure, observed, advance, resize, setHit, x } = setup(t)
  hover(a)
  assert.deepEqual([...observed], [a])
  measure(a, 190, 80)
  resize([{ target: a, borderBoxSize: [{ inlineSize: 80, blockSize: 32 }] }])
  advance(16)
  assert.equal(x(), 185)
  setHit(b)
  document.dispatchEvent(new window.Event('scroll'))
  advance(16); advance(16); advance(400)
  assert.deepEqual([...observed], [b])
  assert.equal(x(), 245)
  const modal = document.createElement('dialog')
  modal.open = true
  document.body.append(modal)
  await Promise.resolve()
  assert.equal(frame.style.opacity, '0')
  hover(a)
  assert.equal(get('[data-prts-corner-target]'), null)
  modal.remove()
  await Promise.resolve()
  hover(b)
  assert.equal(get('[data-prts-corner-target]'), b)
  window.dispatchEvent(new window.Event('pagehide'))
  assert.equal(frame.style.opacity, '0')
  assert.equal(observed.size, 0)
})

test('a reused message row reacts to host attributes without replacing its children', async t => {
  const { a, get } = setup(t)
  const row = get('article')
  assert.equal(a.dataset.prtsConversationControl, 'micro')
  for (const [name, value, expected] of [
    ['data-changed-files', '', undefined], ['data-produced-files-row', '', 'file'],
    ['role', 'dialog', 'cta'], ['data-quote-preview', '', undefined], ['data-turn-trigger', '', undefined],
  ]) {
    row.setAttribute(name, value)
    await Promise.resolve()
    assert.equal(a.dataset.prtsConversationControl, expected, name)
    row.removeAttribute(name)
    await Promise.resolve()
    assert.equal(a.dataset.prtsConversationControl, 'micro')
  }
})
