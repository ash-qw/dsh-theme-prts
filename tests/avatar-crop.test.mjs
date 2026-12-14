import assert from 'node:assert/strict'
import { setImmediate as settle } from 'node:timers/promises'
import test from 'node:test'
import { mountAvatarCrop } from '../src/client/avatar-crop.js'
import { editorDom } from './helpers/dom.mjs'

const original = { revision: 7, image: 'YWJj', crop: { x: .5, y: .5, zoom: 2 } }

function setup(t, { load = async () => original, save } = {}) {
  const dom = editorDom(t, '<button id="trigger">编辑</button><section></section>')
  const { window, get } = dom
  const calls = [], bitmaps = [], arcs = []
  const context = {
    clearRect() {}, drawImage() {}, beginPath() {}, rect() {}, fill() {}, stroke() {},
    arc(x, y, radius) { arcs.push({ x, y, radius }) },
  }
  window.HTMLCanvasElement.prototype.getContext = () => context
  window.createImageBitmap = async () => {
    const bitmap = { width: 200, height: 100, close() { this.closed = true } }
    bitmaps.push(bitmap)
    return bitmap
  }
  const editor = mountAvatarCrop({ panel: get('section'), window, load,
    onSave(...args) { calls.push(args); return save?.(...args) },
  })
  dom.onCleanup(() => editor.dispose())
  const canvas = get('canvas')
  canvas.getBoundingClientRect = () => ({ width: 320 })
  const captured = new Set()
  canvas.hasPointerCapture = id => captured.has(id)
  canvas.setPointerCapture = id => captured.add(id)
  canvas.releasePointerCapture = id => captured.delete(id)
  get('#trigger').focus()
  return { ...dom, editor, canvas, dialog: get('[data-prts-avatar-crop]'), calls, bitmaps, arcs, captured }
}

test('crop clamps drag and zoom to the source, rolls back a cancelled drag, and saves the original with its revision', async t => {
  const { window, document, get, canvas, key, pointer, dialog, editor, calls, bitmaps, arcs, captured } = setup(t)
  await editor.open('user')
  assert.equal(document.activeElement, canvas)
  assert.equal(get('input[type=range]').value, '2')
  const start = arcs.at(-1)
  pointer(canvas, 'down', { clientX: 160 })
  pointer(canvas, 'move', { clientX: 1000 })
  assert.ok(arcs.at(-1).x > start.x)
  pointer(canvas, 'cancel')
  assert.deepEqual(arcs.at(-1), start)
  assert.equal(captured.size, 0)
  key(canvas, 'ArrowDown', { shiftKey: true })
  assert.ok(arcs.at(-1).y > start.y)
  const wheel = new window.WheelEvent('wheel', { deltaY: -2000, ctrlKey: true, cancelable: true })
  canvas.dispatchEvent(wheel)
  assert.equal(wheel.defaultPrevented, true)
  assert.equal(get('input[type=range]').value, '4')
  get('[data-crop-center]').click()
  pointer(canvas, 'down', { clientX: 160 })
  pointer(canvas, 'move', { clientX: -1000 })
  pointer(canvas, 'up')
  get('[data-crop-save]').click()
  await settle()
  assert.deepEqual(calls, [['user', original.image, { zoom: 1, x: .25, y: .5 }, 7]])
  assert.equal(dialog.open, false)
  assert.equal(bitmaps[0].closed, true)
  assert.equal(document.activeElement, get('#trigger'))
})

test('reset needs confirmation, reports save conflicts and preserves the draft for a retry', async t => {
  let fail = true
  const { editor, get, dialog, calls } = setup(t, { save() { if (fail) throw Error('头像已在其他页面更新') } })
  await editor.open('assistant')
  get('[data-crop-reset]').click()
  assert.ok(get('.prts-page-confirm').open)
  get('[data-keep]').click()
  assert.equal(calls.length, 0)
  get('[data-crop-reset]').click()
  get('[data-confirm]').click()
  await settle()
  assert.ok(dialog.open)
  assert.match(get('[data-prts-avatar-crop-status]').textContent, /其他页面更新/)
  assert.deepEqual(calls[0], ['assistant', null, undefined, 7])
  fail = false
  get('[data-crop-save]').click()
  await settle()
  assert.deepEqual(calls[1], ['assistant', original.image, original.crop, 7])
  assert.equal(dialog.open, false)
})

test('a delayed save for another role cannot close the newly opened editor', async t => {
  let done
  const pending = new Promise(resolve => { done = resolve })
  const { editor, get, dialog, bitmaps, calls } = setup(t, { save: () => pending })
  await editor.open('user')
  get('[data-crop-save]').click()
  assert.equal(get('[data-crop-save]').disabled, true)
  editor.close()
  await editor.open('assistant')
  done()
  await settle()
  assert.equal(dialog.open, true)
  assert.equal(bitmaps[0].closed, true)
  assert.ok(!bitmaps[1].closed)
  get('[data-crop-save]').click()
  await settle()
  assert.deepEqual(calls.map(call => call[0]), ['user', 'assistant'])
})

test('closing during image decode releases the result without reviving controls or saving', async t => {
  const { window, editor, get, dialog, calls } = setup(t)
  let done
  const bitmap = { width: 128, height: 128, close() { this.closed = true } }
  window.createImageBitmap = () => new Promise(resolve => { done = resolve })
  const opening = editor.open('assistant')
  await settle()
  editor.close()
  done(bitmap)
  await opening
  assert.equal(bitmap.closed, true)
  assert.equal(dialog.open, false)
  assert.equal(calls.length, 0)
  assert.equal(get('input[type=file]').disabled, true)
})

test('only the captured pointer may end or cancel the current crop drag', async t => {
  const { editor, canvas, pointer, captured, get, calls } = setup(t)
  await editor.open('assistant')
  pointer(canvas, 'down', { clientX: 100 })
  pointer(canvas, 'cancel', { pointerId: 2 })
  assert.ok(captured.has(1))
  pointer(canvas, 'move', { clientX: 172 })
  get('[data-crop-save]').click()
  await settle()
  assert.equal(calls[0][2].x, .75)
  assert.equal(captured.size, 0)
})
