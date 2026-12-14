import assert from 'node:assert/strict'
import test from 'node:test'
import { mountEmblemReorder } from '../src/client/emblem-reorder.js'
import { editorDom } from './helpers/dom.mjs'

function setup(t, { reduced = true } = {}) {
  const rows = ['a', 'b', 'c'].map(key =>
    `<li data-emblem-key="${key}"><button data-prts-emblem-reorder>${key}</button><button data-edit>编辑</button></li>`)
  const dom = editorDom(t, `<section data-prts-theme-settings-scroll><ol>${rows.join('')}</ol></section><output></output>`)
  const { get, window } = dom
  const list = get('ol'), scroller = get('section'), handle = get('[data-prts-emblem-reorder]')
  const order = () => [...list.querySelectorAll('[data-emblem-key]')].map(row => row.dataset.emblemKey)
  const rect = top => ({ left: 10, right: 210, top, bottom: top + 50, width: 200, height: 50 })
  list.getBoundingClientRect = scroller.getBoundingClientRect = () => ({ ...rect(0), bottom: 150 })
  list.getClientRects = () => [list.getBoundingClientRect()]
  for (const row of list.children) {
    row.getBoundingClientRect = () => rect(order().indexOf(row.dataset.emblemKey) * 50)
    row.scrollIntoView = () => {}
  }
  const captures = new Set(), commits = [], frames = new Map(), timers = new Map()
  list.setPointerCapture = id => captures.add(id)
  list.hasPointerCapture = id => captures.has(id)
  list.releasePointerCapture = id => captures.delete(id)
  window.matchMedia = () => ({ matches: reduced })
  window.requestAnimationFrame = fn => { frames.set(fn, fn); return fn }
  window.cancelAnimationFrame = id => frames.delete(id)
  window.setTimeout = fn => { timers.set(fn, fn); return fn }
  window.clearTimeout = id => timers.delete(id)
  const run = (queue, time) => {
    const pending = [...queue.values()]
    queue.clear()
    for (const callback of pending) callback(time)
  }
  const editor = mountEmblemReorder({
    window, list, status: get('output'), canStart: () => true,
    onCommit: (keys, moved) => commits.push([keys, moved]),
  })
  dom.onCleanup(() => editor.dispose())
  return { ...dom, list, scroller, handle, order, editor, captures, commits, frames, timers,
    hold: () => run(timers), frame: time => run(frames, time) }
}

test('keyboard reorder cancels without saving, commits once, and leaves the next keyboard action usable', t => {
  const { get, key, editor, handle, commits, order, document } = setup(t)
  key(handle, ' ')
  key(handle, 'End')
  assert.deepEqual(order(), ['b', 'c', 'a'])
  key(handle, 'Escape')
  assert.deepEqual(order(), ['a', 'b', 'c'])
  assert.equal(commits.length, 0)
  assert.equal(document.activeElement, handle)
  key(handle, 'Enter')
  key(handle, 'ArrowDown')
  key(handle, 'Enter')
  assert.deepEqual(commits, [[['b', 'a', 'c'], 'a']])
  assert.equal(editor.active, false)
  assert.equal(handle.getAttribute('aria-pressed'), 'false')
  let edits = 0
  const edit = get('[data-edit]')
  edit.onclick = () => edits++
  edit.focus()
  edit.click()
  assert.equal(edits, 1)
})

test('a touch swipe scrolls continuously before the hold threshold without ever sorting', t => {
  const { window, handle, pointer, scroller, editor, captures, commits, hold, order } = setup(t)
  pointer(handle, 'down', { pointerType: 'touch', clientY: 80 })
  pointer(window, 'move', { pointerType: 'touch', clientY: 77 })
  pointer(window, 'move', { pointerType: 'touch', clientY: 63 })
  pointer(window, 'move', { pointerType: 'touch', clientY: 40 })
  hold()
  assert.equal(scroller.scrollTop, 40)
  assert.equal(editor.active, false)
  pointer(window, 'up', { pointerType: 'touch' })
  assert.equal(captures.size, 0)
  assert.deepEqual(order(), ['a', 'b', 'c'])
  assert.deepEqual(commits, [])
})

test('a drop before the next animation frame still uses the release position with reduced motion', t => {
  const { window, handle, pointer, hold, editor, commits, frames, get, captures } = setup(t)
  pointer(handle, 'down', { clientX: 60, clientY: 20 })
  hold()
  assert.ok(editor.active)
  assert.ok(get('[data-prts-emblem-drag-ghost]'))
  pointer(window, 'move', { clientX: 60, clientY: 135 })
  pointer(window, 'up', { clientX: 60, clientY: 135 })
  assert.deepEqual(commits, [[['b', 'c', 'a'], 'a']])
  assert.equal(frames.size, 0)
  assert.equal(captures.size, 0)
  assert.equal(get('[data-prts-emblem-drag-ghost]'), null)
})

test('cancelling a lifted row restores order and disposes capture, ghost, timers and frame callbacks', t => {
  const { window, handle, pointer, hold, frame, editor, commits, frames, get, captures, order, timers } = setup(t, { reduced: false })
  pointer(handle, 'down', { clientX: 60, clientY: 20 })
  hold()
  pointer(window, 'move', { clientX: 90, clientY: 130 })
  frame(100)
  assert.deepEqual(order(), ['b', 'c', 'a'])
  assert.match(get('[data-prts-emblem-drag-ghost]').style.transform, /translate3d/)
  window.dispatchEvent(new window.Event('blur'))
  assert.deepEqual(order(), ['a', 'b', 'c'])
  assert.equal(captures.size, 0)
  pointer(handle, 'down', { clientX: 60, clientY: 20 })
  assert.equal(timers.size, 1)
  editor.dispose()
  hold()
  assert.equal(frames.size, 0)
  assert.equal(get('[data-prts-emblem-drag-ghost]'), null)
  assert.deepEqual(commits, [])
})
