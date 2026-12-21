import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createConversationSignal } from '../src/client/conversation-signal.js'
import { normalizePreferences, resetPreferenceGroup } from '../src/client/preferences.js'

function store(value) {
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    set(next) { value = next; for (const fn of [...listeners]) fn() },
    listeners,
  }
}

function mount(t, options = {}, chance = .1) {
  const { window } = new JSDOM('<main data-prts-region="operation"><section data-conversation-variant="main" data-conversation-session="a"></section></main>', {
    url: 'https://example.test', pretendToBeVisual: true,
  })
  const { document } = window
  const motion = new window.EventTarget()
  window.matchMedia = () => motion
  const main = document.querySelector('section')
  const status = store(new Map())
  const permission = store({ currentValue: 'workspace-write' })
  const list = store({})
  const sessions = { list, binding: id => id === 'a' ? { session: { projections: { faceOf: name => name === 'permissions' && permission } } } : undefined }
  const timers = new Map()
  window.setTimeout = (fn, delay) => { timers.set(fn, delay); return fn }
  window.clearTimeout = fn => timers.delete(fn)
  let rolls = 0, ready = !options.late
  const signal = createConversationSignal({
    window, document, getSessionStatus: () => ready && status, getSessions: () => sessions,
    random: () => { rolls++; return chance },
  })
  const update = patch => { Object.assign(options, patch); signal.update(normalizePreferences(options)) }
  const running = (running = true, pendingInteraction) => status.set(new Map([['a', { running, pendingInteraction }]]))
  const fire = delay => {
    assert.deepEqual([...timers.values()], [delay])
    const [fn] = timers.keys()
    timers.delete(fn)
    fn()
  }
  const visible = () => !!document.querySelector('[data-prts-conversation-signal]')
  update({})
  t.after(() => { signal.dispose(); window.close() })
  return { update, running, fire, visible, timers, permission, status, main, list, signal, document, motion, window,
    rolls: () => rolls, connect: () => { ready = true; fire(1000) } }
}

test('normalization and reset keep full access and a half hour as defaults, and preserve zero', () => {
  const custom = normalizePreferences({ signalMode: 'all', signalCooldown: 0 })
  assert.equal(custom.signalCooldown, 0)
  assert.equal(custom.signalMode, 'all')
  for (const p of [normalizePreferences({ signalMode: 'auto', signalCooldown: -5 }), resetPreferenceGroup(custom, 'accessibility')]) {
    assert.equal(p.signalMode, 'full')
    assert.equal(p.signalCooldown, 30)
    assert.equal(p.signalFrequency, 15)
  }
})

test('only a confirmed projection qualifies, with one draw per running session and cooldown shared across rounds', t => {
  const f = mount(t, { late: true })
  f.running()
  f.connect()
  f.permission.set({ currentValue: 'auto' })
  assert.equal(f.rolls(), 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  f.list.set({})
  f.fire(36000)
  assert.ok(f.visible())
  f.fire(9000)
  assert.ok(!f.visible())
  f.running()
  assert.equal(f.rolls(), 2)
  f.running(false)
  f.running()
  assert.equal(f.timers.size, 0)
  f.update({ signalCooldown: 0 })
  f.fire(36000)
  assert.ok(f.visible())
  f.permission.set({ currentValue: 'workspace-write' })
  assert.ok(!f.visible())
  f.update({ signalMode: 'off' })
  for (const store of [f.permission, f.status, f.list]) assert.equal(store.listeners.size, 0)
})

test('a miss is not rerolled on activity or switching back from another session', async t => {
  const f = mount(t, { signalMode: 'all' }, .15)
  f.running()
  f.main.dataset.conversationSession = 'b'
  await Promise.resolve()
  f.main.dataset.conversationSession = 'a'
  await Promise.resolve()
  f.running()
  assert.equal(f.rolls(), 1)
  assert.equal(f.timers.size, 0)
})

test('waiting for input, background tabs, session changes, reduced motion and disposal cancel pending or visible signals', async t => {
  const f = mount(t, { signalMode: 'all', signalCooldown: 0 })
  f.running()
  f.running(true, { kind: 'approval' })
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.running()
  Object.defineProperty(f.document, 'hidden', { value: true, configurable: true })
  f.document.dispatchEvent(new f.window.Event('visibilitychange'))
  assert.equal(f.timers.size, 0)
  delete f.document.hidden
  f.running(false)
  f.running()
  f.fire(36000)
  f.main.remove()
  await Promise.resolve()
  assert.ok(!f.visible())
  f.running(false)
  f.document.querySelector('main').append(f.main)
  await Promise.resolve()
  f.running()
  f.motion.matches = true
  f.motion.dispatchEvent(new f.window.Event('change'))
  assert.equal(f.timers.size, 0)
  f.motion.matches = false
  f.running(false)
  f.running()
  f.fire(36000)
  f.update({ motion: 'reduced' })
  assert.ok(!f.visible())
  assert.equal(f.timers.size, 0)
})

test('another tab firing during the delay and modal dialogs suppress playback', t => {
  const f = mount(t, { signalMode: 'all' })
  f.running()
  f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
  f.fire(36000)
  assert.ok(!f.visible())
  f.running(false)
  f.update({ signalCooldown: 0 })
  f.running()
  f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
  f.fire(36000)
  assert.ok(!f.visible())
})

test('a successful probability draw always shows the eye without another random choice', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 35 }, .2)
  f.running()
  f.fire(42000)
  assert.equal(f.rolls(), 2)
  assert.ok(f.document.querySelector('[data-prts-conversation-signal="gaze"] [data-prts-signal-eye]'))
  f.running(false)
  assert.ok(f.visible())
  f.fire(9000)
  assert.ok(!f.visible())
})

test('finishing cancels pending starts, while a new turn replaces an unfinished farewell', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  f.running()
  f.running(false)
  assert.equal(f.timers.size, 0)
  f.running()
  f.fire(1000)
  f.running(false)
  f.list.set({})
  assert.ok(f.visible())
  f.running()
  assert.ok(!f.visible())
  f.fire(1000)
  assert.ok(f.visible())
  f.running(false)
  f.running(false, { kind: 'approval' })
  assert.ok(!f.visible())
  assert.equal(f.timers.size, 0)
})

test('the previous five percent setting keeps its threshold', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 5 }, .05)
  f.running()
  assert.equal(f.timers.size, 0)
  assert.equal(f.rolls(), 1)
})

test('the frequency slider accepts integer percentages and retains all previous presets', () => {
  for (const signalFrequency of [1, 5, 15, 35, 62, 99, 100]) {
    assert.equal(normalizePreferences({ signalFrequency }).signalFrequency, signalFrequency)
  }
  for (const signalFrequency of [0, 101, 1.5, NaN, '100', null]) {
    assert.equal(normalizePreferences({ signalFrequency }).signalFrequency, 15)
  }
})

test('every run skips the random delay but still observes permissions and cooldown', t => {
  const f = mount(t, { signalFrequency: 100 }, .999)
  f.running()
  assert.equal(f.timers.size, 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  assert.equal(f.rolls(), 0)
  f.fire(1000)
  assert.ok(f.visible())
  f.fire(9000)
  f.running()
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.running()
  assert.equal(f.timers.size, 0)
  f.update({ signalCooldown: 0 })
  f.fire(1000)
  assert.ok(f.visible())
  f.running(false)
  f.running()
  f.fire(1000)
  assert.ok(f.visible())
  f.running(false)
  f.update({ signalFrequency: 99 })
  f.running()
  assert.equal(f.timers.size, 0)
})

test('the isolated eye needs no image request and releases the scene on expiry or interruption', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, .95)
  f.running()
  f.fire(1000)
  assert.equal(f.rolls(), 0)
  assert.ok(f.document.querySelector('[data-prts-conversation-signal="gaze"] [data-prts-signal-eye]'))
  assert.equal(f.document.querySelector('img'), null)
  f.fire(9000)
  assert.ok(!f.visible())
  f.running(false)
  f.running()
  f.fire(1000)
  f.running(true, { kind: 'approval' })
  assert.equal(f.timers.size, 0)
  assert.ok(!f.visible())
})
