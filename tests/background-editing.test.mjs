import assert from 'node:assert/strict'
import test from 'node:test'
import { createBackgroundLayout } from '../src/client/background-layout.js'
import { backgroundRegionMarkup, mountBackgroundRegionEditor } from '../src/client/background-region-editor.js'
import { editorDom } from './helpers/dom.mjs'

function regionEditor(t, slot = 'full', save = async () => {}) {
  const dom = editorDom(t, `<section id="settings"><button data-prts-background-region-open="${slot}"></button>
    <p data-prts-background-status></p>${backgroundRegionMarkup(slot)}</section>`)
  const { window, get, document } = dom
  const state = { revision: 7, [slot]: { id: 'first', width: 1200, height: 600, region: null } }
  const writes = []
  const editor = mountBackgroundRegionEditor({
    section: get('#settings'), window,
    store: { snapshot: () => state, saveRegion: (...args) => { writes.push(args); return save() } },
  })
  dom.onCleanup(() => editor.dispose())
  const stage = get('[data-prts-region-stage]'), box = get('[data-prts-region-box]')
  const trigger = get('[data-prts-background-region-open]')
  stage.getBoundingClientRect = () => ({ left: 30, top: 20, width: 400, height: 200 })
  for (const figure of document.querySelectorAll('figure')) Object.defineProperty(figure, 'clientWidth', { value: 210 })
  trigger.click()
  return { ...dom, state, writes, editor, stage, box, trigger, dialog: get('dialog'), submit: get('[data-prts-region-save]') }
}

test('protection editor moves and resizes with the keyboard, saving against the version opened', async t => {
  const { get, key, box, submit, dialog, trigger, document, writes, state, editor } = regionEditor(t)
  assert.ok(dialog.open)
  assert.ok(get('[data-prts-region-preview="wide"]').nextElementSibling.hidden)
  assert.equal(get('[data-prts-region-preview="narrow"]').nextElementSibling.hidden, false)
  const tick = get('[data-prts-region-ruler="x"] span')
  assert.equal(key(box, 'ArrowRight', { shiftKey: true }), false)
  assert.equal(key(get('[data-prts-region-handle="s"]'), 'ArrowDown'), false)
  assert.equal(box.style.left, '30%')
  assert.ok(Math.abs(parseFloat(box.style.height) - 61) < .001)
  assert.equal(get('[data-prts-region-ruler="x"] b').textContent, '30%')
  assert.equal(get('[data-prts-region-ruler="x"] span'), tick)
  assert.equal(state.full.region, null)
  editor.update({ ...state, revision: 8 }, 'full')
  submit.click()
  submit.click()
  await Promise.resolve()
  assert.equal(writes.length, 1)
  const [[slot, region, revision]] = writes
  assert.equal(slot, 'full')
  assert.equal(revision, 7)
  assert.equal(region.x, .3)
  assert.ok(Math.abs(region.height - .61) < .0001)
  assert.equal(dialog.open, false)
  assert.equal(document.activeElement, trigger)
  assert.match(get('[data-prts-background-status]').textContent, /已保存/)
})

test('drag clamps to the image, ignores secondary pointers and rolls back on cancellation', t => {
  const { pointer, box, stage, get, submit, writes } = regionEditor(t)
  pointer(box, 'down', { clientX: 180, clientY: 90 })
  pointer(box, 'down', { pointerId: 2, clientX: 160, clientY: 100 })
  pointer(stage, 'move', { pointerId: 2, clientX: 0, clientY: 0 })
  assert.equal(box.style.left, '25%')
  pointer(stage, 'move', { clientX: 900, clientY: 500 })
  assert.equal(box.style.left, '50%')
  assert.equal(box.style.top, '40%')
  pointer(stage, 'cancel', {})
  assert.equal(box.style.left, '25%')
  assert.equal(box.style.top, '20%')
  pointer(get('[data-prts-region-handle="nw"]'), 'down', { clientX: 130, clientY: 60 })
  pointer(stage, 'up', { clientX: 10, clientY: 10 })
  submit.click()
  assert.deepEqual(writes, [['full', { x: 0, y: 0, width: .75, height: .8 }, 7]])
})

test('a stale save keeps the draft editable, while replacing the image or changing mode closes it', async t => {
  const { get, key, box, state, editor, trigger, dialog, submit, writes } = regionEditor(t, 'sidebar', async () => { throw Error('版本冲突') })
  const narrow = get('[data-prts-region-preview="narrow"]'), wide = get('[data-prts-region-preview="wide"]')
  assert.equal(narrow.style.height, wide.style.height)
  assert.ok(parseFloat(narrow.style.width) < parseFloat(wide.style.width))
  get('[data-prts-region-clear]').click()
  assert.ok(box.hidden)
  submit.click()
  await Promise.resolve()
  assert.deepEqual(writes, [['sidebar', null, 7]])
  assert.match(get('[data-prts-region-status]').textContent, /版本冲突/)
  assert.ok(dialog.open)
  assert.equal(submit.disabled, false)
  get('[data-prts-region-create]').click()
  assert.equal(box.hidden, false)
  key(box, 'Escape')
  assert.equal(dialog.open, false)
  trigger.click()
  const next = { ...state, sidebar: { ...state.sidebar, id: 'new-image' }, revision: 8 }
  editor.update(next, 'split')
  assert.equal(dialog.open, false)
  trigger.click()
  assert.match(get('img').src, /new-image$/)
  editor.update(next, 'off')
  assert.equal(dialog.open, false)
  editor.dispose()
  trigger.click()
  assert.equal(dialog.open, false)
})

test('a completed save cannot steal focus or announce the wrong image after a remote replacement', async t => {
  let complete
  const pending = new Promise(resolve => { complete = resolve })
  const { get, document, submit, state, editor } = regionEditor(t, 'full', () => pending)
  submit.click()
  editor.update({ revision: 9, full: { ...state.full, id: 'replacement' } }, 'full')
  const other = document.body.appendChild(document.createElement('input'))
  other.focus()
  complete()
  await pending
  assert.equal(document.activeElement, other)
  assert.equal(get('[data-prts-background-status]').textContent, '')
})

function setSize(node, width, height) {
  Object.defineProperties(node, {
    clientWidth: { value: width, configurable: true },
    clientHeight: { value: height, configurable: true },
  })
}

test('protected backgrounds share sidebar coordinates, resize before paint and release old host nodes', async t => {
  const { window, document, get, onCleanup } = editorDom(t, `<main data-prts-region="frame">
    <section data-prts-region="operation"></section><aside data-prts-region="sessions"></aside><nav data-prts-nav-rail></nav></main>`)
  const root = document.documentElement, frame = get('main'), sidebar = get('aside'), rail = get('nav')
  setSize(frame, 800, 600)
  setSize(sidebar, 250, 600)
  root.style.setProperty('--prts-nav-width', '50px')
  window.innerWidth = 1000
  window.innerHeight = 600
  let resize
  const targets = new Set(), pending = new Set()
  window.requestAnimationFrame = fn => { pending.add(fn); return fn }
  window.cancelAnimationFrame = fn => pending.delete(fn)
  const paint = () => { for (const fn of pending) { pending.delete(fn); fn() } }
  window.ResizeObserver = class {
    constructor(fn) { resize = fn }
    observe(node) { targets.add(node) }
    disconnect() { targets.clear() }
  }
  const layout = createBackgroundLayout({ window, document })
  onCleanup(() => layout.dispose())
  const photo = { width: 1200, height: 600, region: { x: .9, y: .1, width: .1, height: .25 } }
  const photos = { full: photo, sidebar: photo, conversation: photo }
  layout.update(photos)
  assert.equal(pending.size, 0)
  layout.setEnabled(true)
  layout.update(photos)
  assert.equal(pending.size, 1)
  paint()
  const value = (node, name) => node.style.getPropertyValue('--prts-protected-' + name)
  assert.equal(value(root, 'full-x'), '-200px')
  assert.equal(value(root, 'conversation-x'), '-400px')
  assert.equal(value(root, 'sidebar-x'), '')
  for (const node of [rail, sidebar]) {
    assert.equal(value(node, 'sidebar-x'), '-900px')
    assert.equal(value(node, 'sidebar-width'), '1200px')
  }
  const changes = new window.MutationObserver(() => {})
  changes.observe(root, { subtree: true, attributes: true, attributeFilter: ['style'] })
  resize()
  assert.equal(changes.takeRecords().length, 0)
  changes.disconnect()
  setSize(sidebar, 300, 600)
  window.dispatchEvent(new window.Event('resize'))
  resize()
  assert.equal(pending.size, 0)
  assert.equal(value(rail, 'sidebar-x'), '-850px')
  const newRail = document.createElement('nav')
  newRail.setAttribute('data-prts-nav-rail', '')
  rail.replaceWith(newRail)
  await Promise.resolve()
  paint()
  assert.equal(value(rail, 'sidebar-x'), '')
  assert.equal(value(newRail, 'sidebar-x'), '-850px')
  const newSidebar = document.createElement('aside')
  newSidebar.dataset.prtsRegion = 'sessions'
  setSize(newSidebar, 350, 600)
  sidebar.replaceWith(newSidebar)
  await Promise.resolve()
  paint()
  assert.equal(value(sidebar, 'sidebar-width'), '')
  assert.equal(value(newSidebar, 'sidebar-x'), '-800px')
  assert.deepEqual(targets, new Set([frame, newSidebar]))
  layout.setEnabled(false)
  assert.equal(targets.size, 0)
  assert.equal(value(newSidebar, 'sidebar-x'), '')
  assert.equal(value(newRail, 'sidebar-width'), '')
  assert.equal(value(root, 'full-x'), '')
  layout.setEnabled(true)
  layout.dispose()
  window.dispatchEvent(new window.Event('resize'))
  assert.equal(pending.size, 0)
})
