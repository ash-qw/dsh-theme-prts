import test from 'node:test'
import assert from 'node:assert/strict'
import { createDom } from './helpers/dom.mjs'
import { mountFileDrop } from '../src/client/file-drop.js'

function fixture(t) {
  const { window } = createDom(`<div id="area"><span></span>
    <input type="file" accept="image/png, image/jpeg, image/avif">
    <input type="file" accept=".prts-theme.json, application/json"></div>`)
  const area = window.document.querySelector('#area')
  const [image, theme] = area.querySelectorAll('input')
  const changes = [], errors = []
  const state = { enabled: true, input: image }
  for (const input of [image, theme]) Object.defineProperty(input, 'files', { value: [], writable: true })
  area.addEventListener('change', event => changes.push(...event.target.files))
  const drop = mountFileDrop({ area, input: () => state.input, enabled: () => state.enabled, onError: message => errors.push(message) })
  t.after(() => { drop.dispose(); window.close() })
  function dispatch(type, data, target = area) {
    const event = new window.Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: data })
    target.dispatchEvent(event)
    return event
  }
  const active = () => area.hasAttribute('data-prts-drop-active')
  return { area, state, image, theme, changes, errors, dispatch, active, drop }
}

const png = { name: 'one.png', type: 'image/png' }
const fileData = () => ({ types: ['Files'], files: [png] })

test('nested drag events keep the target highlighted until leaving or dropping exactly once', t => {
  const { area, dispatch, changes, active, drop } = fixture(t)
  const data = fileData(), child = area.querySelector('span')
  dispatch('dragenter', data)
  dispatch('dragenter', data, child)
  dispatch('dragleave', data, child)
  assert.equal(active(), true)
  dispatch('dragover', data)
  assert.equal(data.dropEffect, 'copy')
  assert.equal(dispatch('drop', data).defaultPrevented, true)
  assert.equal(active(), false)
  assert.deepEqual(changes, [png])
  dispatch('dragenter', data)
  dispatch('dragleave', data)
  assert.equal(active(), false)
  drop.dispose()
  assert.equal(dispatch('drop', data).defaultPrevented, false)
  assert.deepEqual(changes, [png])
})

test('disabled, hidden or inert targets and a mid-drag state change cannot feed the file picker', t => {
  const { area, dispatch, state, changes, active, image } = fixture(t)
  const data = fileData()
  dispatch('dragenter', data)
  state.enabled = false
  dispatch('dragover', data)
  assert.equal(data.dropEffect, 'none')
  assert.equal(active(), false)
  dispatch('drop', data)
  state.enabled = true
  image.disabled = true
  dispatch('drop', data)
  image.disabled = false
  for (const attr of ['inert', 'hidden']) {
    area.setAttribute(attr, '')
    dispatch('dragenter', data)
    dispatch('drop', data)
    assert.equal(active(), false)
    area.removeAttribute(attr)
  }
  for (const type of ['dragenter', 'dragover', 'drop']) {
    assert.equal(dispatch(type, { types: ['text/plain'], files: [] }).defaultPrevented, false)
  }
  assert.deepEqual(changes, [])
})

test('only a missing image MIME type falls back to the extension and the current input owns validation', t => {
  const { dispatch, state, image, theme, changes, errors } = fixture(t)
  const avif = { name: 'image.AVIF', type: '' }
  const json = { name: 'backup.PRTS-THEME.JSON', type: '' }
  for (const files of [[png, png], [{ ...png, type: 'text/plain' }], [json], [avif]]) dispatch('drop', { files })
  assert.deepEqual(image.files, [avif])
  assert.equal(errors.length, 3)
  assert.match(errors[0], /一个文件/)
  assert.match(errors[1], /文件类型/)
  state.input = theme
  dispatch('drop', { files: [json] })
  assert.deepEqual(theme.files, [json])
  assert.deepEqual(changes, [avif, json])
})
