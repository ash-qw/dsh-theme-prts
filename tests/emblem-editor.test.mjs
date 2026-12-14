import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createCustomEmblemStore, customEmblemMarkup, defaultEmblemConfiguration, mountCustomEmblemEditor } from '../src/client/custom-emblem.js'
import { editorDom } from './helpers/dom.mjs'

const builtins = [{ key: 'a', label: '甲' }, { key: 'b', label: '乙' }]
const points = [0, 1, 2, 3].map(i => ({ x: i / 10, y: 0, kind: 'fill', latticeColumn: i, latticeRow: 0 }))
const mask = { version: 1, targets: Object.fromEntries(['sparse', 'light', 'standard', 'dense', 'ultra'].map(key => [key, points])) }
const draft = (id, params = {}) => ({ draftId: id, label: id + '.png', params, value: mask, previewPoints: points })
const custom = id => ({ ...mask, kind: 'custom', key: id, draftId: id, label: id + '.png' })
const response = value => ({ ok: !value.error, json: async () => structuredClone(value) })

async function setup(t, { hero = null, initiallyOffline = false } = {}) {
  const dom = editorDom(t, `<div id="panel">${customEmblemMarkup()}</div>`)
  const { window, get } = dom
  const server = {
    state: { revision: 3, configuration: { ...defaultEmblemConfiguration(builtins), hero } },
    offline: initiallyOffline,
    save(data) {
      if (data.revision !== this.state.revision) return { error: '版本冲突' }
      const populate = entry => entry?.draftId ? { ...mask, ...entry } : entry
      const { hero, conversation } = data.configuration
      return this.state = { revision: data.revision + 1,
        configuration: { version: 2, hero: populate(hero), conversation: conversation.map(populate) } }
    },
    preview: data => draft('preview', data.params),
    import: data => draft(data.name, { mode: 'lineart', threshold: 80 }),
  }
  const requests = []
  window.fetch = async (url, init) => {
    const path = url.slice('/prts-theme-api/emblems/'.length)
    const data = init.body && JSON.parse(init.body)
    requests.push({ path, data, signal: init.signal })
    if (server.offline) return response({ error: '网络不可用' })
    if (path === 'configuration') return response(data ? await server.save(data) : server.state)
    if (path === 'import') return response(await server.import(data))
    if (path === 'preview') return response(await server.preview(data))
    if (path.startsWith('draft/')) return response(draft(path.split('/')[1], { zoom: 1.3 }))
    throw Error('Unexpected path ' + path)
  }
  const item = key => get(`[data-prts-emblem-${key}]`)
  const store = createCustomEmblemStore({ window, emblems: builtins })
  const editor = mountCustomEmblemEditor({ panel: get('#panel'), window, store })
  dom.onCleanup(() => { editor.dispose(); store.dispose() })
  await store.ready
  await setImmediate()
  const change = (input, value) => {
    if (input.type === 'file') Object.defineProperty(input, 'files', { value: [value], configurable: true })
    else input.value = String(value)
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
  }
  const importPackage = async name => {
    change(item('source'), 'package')
    change(item('import'), { size: 123, text: async () => JSON.stringify({ name }) })
    await setImmediate()
  }
  const timers = new Map()
  window.setTimeout = fn => { timers.set(fn, fn); return fn }
  window.clearTimeout = id => timers.delete(id)
  const flush = async () => {
    const callbacks = [...timers.values()]
    timers.clear()
    for (const fn of callbacks) fn()
    await setImmediate()
  }
  const writes = () => requests.filter(r => r.path === 'configuration' && r.data)
  return { ...dom, server, requests, writes, store, editor, item, change, importPackage, flush }
}

test('offline startup never exposes the default emblem list as writable and recovers on refresh', async t => {
  const { server, store, item, get, writes } = await setup(t, { initiallyOffline: true, hero: custom('saved') })
  assert.equal(store.revision, -1)
  assert.ok(item('add').disabled)
  assert.ok(get('[data-emblem-action="delete"]').disabled)
  assert.match(item('status').textContent, /暂时无法读取/)
  item('add').click()
  assert.equal(item('workspace').open, false)
  server.offline = false
  await store.refresh()
  assert.equal(item('add').disabled, false)
  assert.match(item('hero-row').textContent, /saved.png/)
  assert.doesNotMatch(item('status').textContent, /暂时无法读取/)
  assert.deepEqual(writes(), [])
})

test('import is preview-only, discard can be cancelled, and applying saves a draft reference just once', async t => {
  const { item, key, importPackage, writes, store } = await setup(t)
  item('add').click()
  await importPackage('first')
  assert.equal(item('mode').value, 'lineart')
  assert.equal(item('line-options').hidden, false)
  assert.equal(item('threshold').value, '80')
  assert.equal(item('preview').hidden, false)
  key(item('preview'), 'Escape')
  assert.ok(item('discard').open)
  item('keep').click()
  assert.equal(item('discard').open, false)
  assert.ok(item('workspace').open)
  assert.deepEqual(writes(), [])
  item('apply').click()
  item('apply').click()
  await setImmediate()
  assert.equal(writes().length, 1)
  const [{ data }] = writes()
  assert.equal(data.revision, 3)
  const saved = data.configuration.conversation.at(-1)
  assert.equal(saved.draftId, 'first')
  assert.equal('targets' in saved, false)
  assert.equal(store.revision, 4)
  assert.equal(item('workspace').open, false)
  assert.equal(item('list').children.length, 3)
  assert.match(item('list').textContent, /first.png/)
})

test('a rejected save may be retried, but a concurrent edit invalidates its former list position', async t => {
  const { server, store, get, item, importPackage, writes } = await setup(t)
  get('[data-emblem-action="edit"]').click()
  await importPackage('replace-first')
  server.offline = true
  item('apply').click()
  await setImmediate()
  assert.match(item('status').textContent, /网络不可用/)
  assert.ok(item('workspace').open)
  assert.equal(item('apply').disabled, false)
  server.offline = false
  server.state.revision++
  server.state.configuration.conversation.reverse()
  item('apply').click()
  await setImmediate()
  assert.equal(store.get().conversation[0].key, 'b')
  assert.equal(item('workspace').open, false)
  assert.match(item('status').textContent, /重新选择/)
  item('apply').click()
  assert.equal(writes().length, 2)
  assert.equal(server.state.configuration.conversation[0].key, 'b')
})

test('drag cancellation restores parameters and keyboard nudges are coalesced before reprocessing', async t => {
  const { item, pointer, key, importPackage, flush, requests, writes } = await setup(t)
  item('add').click()
  await importPackage('drag')
  const canvas = item('preview')
  let capture
  canvas.getBoundingClientRect = () => ({ width: 280 })
  canvas.setPointerCapture = id => { capture = id }
  canvas.hasPointerCapture = id => capture === id
  canvas.releasePointerCapture = () => { capture = undefined }
  pointer(canvas, 'down', { clientX: 50, clientY: 50 })
  pointer(canvas, 'move', { clientX: 450, clientY: 70 })
  assert.equal(item('x').value, '0.5')
  assert.ok(item('apply').disabled)
  key(canvas, 'Escape')
  assert.equal(capture, undefined)
  assert.equal(item('x').value, '0')
  assert.equal(item('apply').disabled, false)
  key(canvas, 'ArrowRight', { shiftKey: true })
  key(canvas, 'ArrowDown')
  await flush()
  const previews = () => requests.filter(r => r.path === 'preview')
  assert.equal(previews().length, 1)
  assert.equal(previews()[0].data.draftId, 'drag')
  assert.equal(previews()[0].data.params.x, .025)
  assert.equal(previews()[0].data.params.y, .005)
  pointer(canvas, 'down', { clientX: 50, clientY: 50 })
  pointer(canvas, 'up', { clientX: 100, clientY: 50 })
  await setImmediate()
  assert.equal(previews()[1].data.params.x, .225)
  item('center').click()
  await setImmediate()
  assert.equal(previews()[2].data.params.x, 0)
  assert.deepEqual(writes(), [])
})

test('closing an editor aborts its preview and a late completion cannot replace the next draft', async t => {
  const { item, get, server, importPackage, change, flush, requests, writes } = await setup(t)
  let finish
  server.preview = () => new Promise(resolve => { finish = resolve })
  item('add').click()
  await importPackage('old')
  change(item('zoom'), '1.5')
  await flush()
  const pending = requests.find(r => r.path === 'preview')
  assert.ok(pending)
  assert.equal(pending.signal.aborted, false)
  item('cancel').click()
  item('discard-apply').click()
  assert.ok(pending.signal.aborted)
  get('[data-emblem-action="hero"]').click()
  await importPackage('hero')
  finish(draft('stale'))
  await setImmediate()
  item('apply').click()
  await setImmediate()
  assert.equal(writes().length, 1)
  assert.equal(writes()[0].data.configuration.hero.draftId, 'hero')
  assert.equal(writes()[0].data.configuration.conversation.length, 2)
})

test('prefetch and edit share the saved draft, reset asks for confirmation only for affected assets', async t => {
  const { get, item, editor, requests, writes, store, document } = await setup(t, { hero: custom('hero') })
  await editor.prefetch()
  get('[data-emblem-action="hero"]').click()
  await setImmediate()
  assert.equal(requests.filter(r => r.path === 'draft/hero').length, 1)
  assert.equal(item('zoom').value, '1.3')
  assert.equal(item('workspace').getAttribute('aria-busy'), 'false')
  item('cancel').click()
  const reset = get('[data-emblem-action="reset-hero"]')
  reset.click()
  assert.equal(item('reset-confirm').open, true)
  assert.equal(document.activeElement, item('reset-cancel'))
  assert.equal(item('reset-exports').children.length, 1)
  assert.match(item('reset-exports').textContent, /hero.png/)
  item('reset-cancel').click()
  assert.equal(document.activeElement, reset)
  assert.deepEqual(writes(), [])
  reset.click()
  item('reset-proceed').click()
  await setImmediate()
  assert.equal(item('reset-confirm').open, false)
  assert.equal(writes().length, 1)
  assert.equal(store.get().hero, null)
  assert.deepEqual(store.get().conversation.map(e => e.key), ['a', 'b'])
})
