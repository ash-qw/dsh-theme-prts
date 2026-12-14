import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { createAvatarStore } from '../src/client/custom-avatar.js'
import { createBackgroundStore, backgroundMarkup, mountBackgroundSettings } from '../src/client/custom-background.js'
import { editorDom } from './helpers/dom.mjs'

const ok = value => ({ ok: true, json: async () => value })
const conflict = { ok: false, status: 409, json: async () => ({ error: '其他页面已修改' }) }

function setup(t, kind) {
  const dom = editorDom(t, kind === 'avatars' ? '' : backgroundMarkup())
  const { window, document, onCleanup } = dom
  const calls = [], responses = []
  window.fetch = async (path, options) => {
    assert.equal(options.credentials, 'same-origin')
    if (options.method === 'POST') assert.equal(options.headers['x-prts-request'], '1')
    calls.push({ path, data: options.body && JSON.parse(options.body) })
    assert.ok(responses.length, 'unexpected request ' + path)
    return responses.shift()
  }
  const store = (kind === 'avatars' ? createAvatarStore : createBackgroundStore)({ window, document })
  onCleanup(() => store.dispose())
  return { ...dom, store, responses, calls, root: document.documentElement }
}

test('avatar editing keeps original bytes separate from the rendered avatar and reloads on conflict', async t => {
  const { store, calls, responses, root } = setup(t, 'avatars')
  const draft = { revision: 4, image: 'YWJj', crop: { x: .5, y: .5, zoom: 2 } }
  responses.push(ok(draft), conflict, ok({ revision: 5, user: 'data:image/png;base64,VA==' }))
  assert.deepEqual(await store.edit('user'), draft)
  assert.equal(store.revision, -1)
  await assert.rejects(store.save('user', draft.image, draft.crop, draft.revision), /其他页面已修改/)
  assert.deepEqual(calls.map(call => call.path), [
    '/prts-theme-api/avatars/edit/user', '/prts-theme-api/avatars/configuration', '/prts-theme-api/avatars/configuration',
  ])
  assert.deepEqual(calls[1].data, { role: 'user', ...draft })
  assert.equal(store.revision, 5)
  assert.match(root.style.getPropertyValue('--prts-custom-user-avatar'), /VA==/)
  responses.push(ok({ revision: 6, user: null }), conflict)
  await store.save('user', null)
  assert.deepEqual(calls[3].data, { role: 'user', image: null, revision: 5 })
  assert.equal(root.style.getPropertyValue('--prts-custom-user-avatar'), '')
  assert.equal(root.style.getPropertyValue('--prts-user-avatar-label'), '"我"')
  await assert.rejects(store.edit('assistant'), /其他页面已修改/)
})

const full = {
  id: '789abcde-1234-1234-1234-123456789abc', width: 900, height: 600,
  region: { x: .25, y: .25, width: .5, height: .5 },
}

function backgroundFixture(t) {
  const fixture = setup(t, 'backgrounds')
  const { get, store, window, document, onCleanup } = fixture
  const released = []
  window.URL.createObjectURL = file => 'blob:' + file.name
  window.URL.revokeObjectURL = url => released.push(url)
  store.applySnapshot({ revision: 7, full })
  const ui = mountBackgroundSettings({ panel: document, window, store, onChange() {} })
  onCleanup(() => ui.dispose())
  ui.update({ backgroundMode: 'full' })
  const select = (size = 3) => {
    const input = get('[data-prts-background-file="full"]')
    const file = new window.File(['abc'], 'image.webp', { type: 'image/webp' })
    Object.defineProperty(file, 'size', { value: size })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
  }
  const status = get('[data-prts-background-status]')
  const saved = () => new Promise(resolve => {
    const observer = new window.MutationObserver(() => {
      if (status.textContent.includes('正在保存')) return
      observer.disconnect()
      resolve(status.textContent)
    })
    observer.observe(status, { childList: true })
  })
  return { ...fixture, select, status, saved, released, ui, dialog: get('[data-prts-background-confirm]') }
}

test('background confirmation cleans up previews on Escape and unmount without touching storage', async t => {
  const { select, status, dialog, key, calls, released, get, document, ui } = backgroundFixture(t)
  select(10 * 1024 * 1024 + 1)
  assert.match(status.textContent, /10 MB/)
  assert.equal(dialog.open, false)
  select()
  assert.equal(dialog.open, true)
  assert.match(dialog.querySelector('p').textContent, /保护区域/)
  assert.equal(get('[data-prts-background-after]').src, 'blob:image.webp')
  assert.equal(key(dialog, 'Escape'), false)
  assert.equal(document.activeElement, get('[data-prts-background-upload="full"]'))
  assert.equal(dialog.querySelectorAll('img[src]').length, 0)
  select()
  ui.dispose()
  await settle()
  assert.equal(dialog.open, false)
  assert.deepEqual(released, ['blob:image.webp', 'blob:image.webp'])
  assert.deepEqual(calls, [])
})

test('replacement uses the version shown for confirmation and removal uses the refreshed version', async t => {
  const { select, calls, responses, store, get, released, saved, root } = backgroundFixture(t)
  select()
  const current = { revision: 8, full: { ...full, id: 'abbcdef0-0000-1234-1234-123456789abc' } }
  store.applySnapshot(current)
  responses.push(conflict, ok(current), ok({ revision: 9, full: null }))
  get('[data-prts-background-confirm-apply]').click()
  assert.match(await saved(), /其他页面已修改/)
  assert.deepEqual(calls[0].data, { slot: 'full', revision: 7, image: 'YWJj' })
  assert.equal(calls[1].data, undefined)
  assert.deepEqual(released, ['blob:image.webp'])
  assert.match(root.style.getPropertyValue('--prts-background-full'), /abbcdef0/)
  get('[data-prts-background-remove="full"]').click()
  assert.match(await saved(), /已移除/)
  assert.deepEqual(calls[2].data, { slot: 'full', revision: 8, image: null })
  assert.equal(root.hasAttribute('data-prts-background-full'), false)
})

test('a region save cannot replace a newer snapshot delivered before the HTTP acknowledgement', async t => {
  const { store, calls, responses } = setup(t, 'backgrounds')
  store.applySnapshot({ revision: 7, full })
  responses.push(ok({ revision: 8, full: { ...full, region: null } }), conflict, ok({ revision: 10, full: null }))
  const save = store.saveRegion('full', null)
  store.applySnapshot({ revision: 9, full })
  await save
  assert.deepEqual(calls[0].data, { slot: 'full', region: null, revision: 7 })
  assert.deepEqual(store.snapshot(), { revision: 9, full })
  await assert.rejects(store.saveRegion('full', null, 8), /其他页面已修改/)
  assert.deepEqual(store.snapshot(), { revision: 10, full: null })
})
