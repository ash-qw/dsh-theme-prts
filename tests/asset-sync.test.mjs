import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { createDom } from './helpers/dom.mjs'
import { createAssetSync } from '../src/client/asset-sync.js'
import { createAvatarStore } from '../src/client/custom-avatar.js'
import { createBackgroundStore } from '../src/client/custom-background.js'
import { createCustomEmblemStore } from '../src/client/custom-emblem.js'

function fixture(t, { streaming = true } = {}) {
  const { window } = createDom('', { url: 'http://localhost/' })
  const { document } = window
  const events = [], pending = { avatars: [], backgrounds: [], emblems: [] }
  const reads = []
  if (streaming) window.EventSource = class {
    constructor(url) { this.url = url; events.push(this) }
    notify(value) { this.onmessage({ data: JSON.stringify(value) }) }
    close() { this.closed = true }
  }
  window.fetch = (url, { signal }) => new Promise((resolve, reject) => {
    const kind = url.split('/')[2]
    assert.equal(url, '/prts-theme-api/' + kind + '/configuration')
    reads.push(kind)
    pending[kind].push({ signal, reject, send(revision, value = {}) {
      resolve({ ok: true, json: async () => ({ revision, ...value }) })
    } })
  })
  const stores = {
    avatars: createAvatarStore({ window, document }),
    backgrounds: createBackgroundStore({ window, document }),
    emblems: createCustomEmblemStore({ window, emblems: [{ key: 'a', label: 'A' }] }),
  }
  const sync = createAssetSync({ window, stores })
  function dispose() {
    sync.dispose()
    for (const store of Object.values(stores)) store.dispose()
  }
  t.after(() => { dispose(); window.close() })
  const focus = () => window.dispatchEvent(new window.Event('focus'))
  const initial = async () => {
    pending.avatars[0].send(0)
    pending.backgrounds[0].send(0)
    pending.emblems[0].send(0, { configuration: stores.emblems.defaults() })
    await settle()
  }
  return { events, pending, stores, reads, initial, dispose, root: document.documentElement, focus }
}
const zero = { avatars: 0, backgrounds: 0, emblems: 0 }

test('one stream coalesces newer revisions during initial load and ignores duplicate and stale notifications', async t => {
  const { events, pending, stores, initial, reads, focus, root } = fixture(t)
  assert.deepEqual(events.map(event => event.url), ['/prts-theme-api/events'])
  const [stream] = events
  stream.notify({ ...zero, avatars: 1 })
  stream.notify({ ...zero, avatars: 4 })
  stream.notify({ ...zero, avatars: 3 })
  assert.equal(reads.length, 3)
  await initial()
  assert.equal(pending.avatars.length, 2)
  stream.notify({ ...zero, avatars: 5 })
  pending.avatars[1].send(4)
  await settle()
  assert.equal(pending.avatars.length, 3)
  pending.avatars[2].send(5, { user: 'data:image/png;base64,YQ==' })
  await settle()
  assert.equal(stores.avatars.revision, 5)
  const style = root.style.getPropertyValue('--prts-custom-user-avatar')
  assert.match(style, /YQ==/)
  stores.avatars.applySnapshot({ revision: 5, user: null })
  assert.equal(root.style.getPropertyValue('--prts-custom-user-avatar'), style)
  stream.notify({ ...zero, avatars: 5 })
  stream.notify(zero)
  stream.notify({ avatars: '6', backgrounds: -5, emblems: 1.2 })
  stream.onmessage({ data: 'bad json' })
  focus()
  assert.equal(reads.length, 5)
})

test('a failed read retries on focus, reconnect catches missed updates, and stale servers cannot spin', async t => {
  const { events, pending, initial, stores, focus, reads } = fixture(t)
  await initial()
  events[0].notify({ ...zero, backgrounds: 2 })
  pending.backgrounds[1].reject(Error('offline'))
  await settle()
  assert.equal(reads.length, 4)
  focus()
  assert.equal(reads.length, 5)
  pending.backgrounds[2].send(2)
  await settle()
  assert.equal(stores.backgrounds.revision, 2)
  events[0].onerror()
  events[0].notify({ ...zero, backgrounds: 2, emblems: 2 })
  pending.emblems[1].send(0)
  await settle()
  pending.emblems[2].send(0)
  await settle()
  assert.equal(pending.emblems.length, 3)
  events[0].notify({ ...zero, backgrounds: 2, emblems: 3 })
  pending.emblems[3].send(3, { configuration: stores.emblems.defaults() })
  await settle()
  assert.equal(stores.emblems.revision, 3)
  events[0].readyState = 2
  events[0].onerror()
  focus()
  assert.equal(events.length, 2)
  assert.equal(reads.length, 11)
})

test('without EventSource focus refreshes once per asset and overlapping focus events share reads', async t => {
  const { initial, reads, focus } = fixture(t, { streaming: false })
  await initial()
  focus(); focus()
  assert.equal(reads.length, 6)
})

test('disposal aborts reads, clears rendered assets and ignores delayed responses and events', async t => {
  const { events, pending, root, dispose, reads, initial, focus } = fixture(t)
  await initial()
  events[0].notify({ avatars: 1, backgrounds: 1, emblems: 1 })
  pending.avatars[1].send(1, { assistant: 'data:image/png;base64,YQ==' })
  await settle()
  assert.ok(root.style.getPropertyValue('--prts-custom-assistant-avatar'))
  dispose()
  assert.equal(events[0].closed, true)
  for (const calls of Object.values(pending)) assert.ok(calls[1].signal.aborted)
  pending.backgrounds[1].send(1, { full: { id: '01234567-1234-1234-1234-0123456789ab' } })
  events[0].notify({ avatars: 5, backgrounds: 5, emblems: 5 })
  focus()
  await settle()
  assert.equal(reads.length, 6)
  assert.equal(root.style.getPropertyValue('--prts-custom-assistant-avatar'), '')
  assert.equal(root.hasAttribute('data-prts-background-full'), false)
})
