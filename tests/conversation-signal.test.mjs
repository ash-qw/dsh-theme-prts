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
  let now = 0
  window.performance.now = () => now
  const timers = new Map()
  window.setTimeout = (fn, delay) => { timers.set(fn, delay); return fn }
  window.clearTimeout = fn => timers.delete(fn)
  let rolls = 0, ready = !options.late
  const signal = createConversationSignal({
    window, document, getSessionStatus: () => ready && status, getSessions: () => sessions,
    random: () => { rolls++; return Array.isArray(chance) ? chance.shift() : chance },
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
    advance: ms => { now += ms }, rolls: () => rolls, connect: () => { ready = true; fire(1000) } }
}

test('normalization and reset keep full access and a half hour as defaults, and preserve zero', () => {
  const custom = normalizePreferences({ permissionSignal: false, signalMode: 'all', signalCooldown: 0 })
  assert.equal(custom.permissionSignal, false)
  assert.equal(custom.signalCooldown, 0)
  assert.equal(custom.signalMode, 'all')
  for (const p of [normalizePreferences({ signalMode: 'auto', signalCooldown: -5 }), resetPreferenceGroup(custom, 'accessibility')]) {
    assert.equal(p.permissionSignal, true)
    assert.equal(p.signalMode, 'full')
    assert.equal(p.signalCooldown, 30)
    assert.equal(p.signalFrequency, 15)
  }
})

test('only a confirmed projection qualifies, with one initial draw per running session and cooldown shared across rounds', t => {
  const f = mount(t, { late: true, permissionSignal: false })
  f.running()
  f.connect()
  f.running(false)
  f.running()
  f.permission.set({ currentValue: 'auto' })
  assert.equal(f.rolls(), 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  f.list.set({})
  f.fire(500)
  assert.ok(f.visible())
  f.fire(9000)
  assert.ok(!f.visible())
  f.running()
  assert.equal(f.rolls(), 2)
  f.running(false)
  f.running()
  assert.equal(f.timers.size, 0)
  f.update({ signalCooldown: 0 })
  f.fire(500)
  assert.ok(f.visible())
  f.permission.set({ currentValue: 'workspace-write' })
  assert.ok(!f.visible())
  f.update({ signalMode: 'off' })
  for (const store of [f.permission, f.status, f.list]) assert.equal(store.listeners.size, 0)
})

test('full access interference is independent of the eye, running state and stored cooldown', t => {
  const f = mount(t, { signalMode: 'off' })
  const burst = () => f.document.querySelector('[data-prts-permission-signal="conversation"]')
  const full = () => f.permission.set({ currentValue: 'danger-full-access' })
  f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
  assert.equal(burst(), null)
  full()
  assert.equal(burst(), null)
  const [pending] = f.timers.keys()
  full()
  assert.ok(f.timers.has(pending))
  f.fire(1000)
  const first = burst()
  assert.ok(first)
  assert.equal(first.querySelector('[data-prts-signal-eye]'), null)
  f.list.set({})
  full()
  assert.equal(burst(), first)
  f.fire(1400)
  assert.equal(burst(), null)
  full()
  assert.equal(burst(), null)
  f.permission.set({ currentValue: 'workspace-write' })
  full()
  f.fire(1000)
  assert.ok(burst())
  f.update({ permissionSignal: false })
  assert.equal(burst(), null)
  assert.equal(f.timers.size, 0)
  assert.equal(f.permission.listeners.size, 0)
  f.update({ permissionSignal: true })
  assert.equal(burst(), null)
  assert.equal(f.rolls(), 0)
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), null)
})

test('initial permission hydration, reduced motion and rebinding a full-access session stay quiet', async t => {
  const f = mount(t, { signalMode: 'all' })
  const full = () => f.permission.set({ currentValue: 'danger-full-access' })
  const normal = () => f.permission.set({ currentValue: 'workspace-write' })
  f.permission.set(undefined)
  full()
  assert.equal(f.timers.size, 0)
  normal()
  f.motion.matches = true
  full()
  f.motion.matches = false
  f.motion.dispatchEvent(new f.window.Event('change'))
  assert.equal(f.timers.size, 0)
  normal()
  full()
  assert.deepEqual([...f.timers.values()], [1000])
  assert.equal(f.document.querySelector('[data-prts-permission-signal]'), null)
  f.main.dataset.conversationSession = 'b'
  await Promise.resolve()
  f.main.dataset.conversationSession = 'a'
  await Promise.resolve()
  assert.equal(f.timers.size, 0)
  assert.equal(f.document.querySelector('[data-prts-permission-signal]'), null)
  normal()
  full()
  normal()
  assert.equal(f.timers.size, 0)
})

test('the full-access delay is cancelled by disabling interference, hiding the page or reducing motion', t => {
  for (const reason of ['disabled', 'hidden', 'reduced', 'disposed']) {
    const f = mount(t, { signalMode: 'all' })
    f.permission.set({ currentValue: 'danger-full-access' })
    assert.deepEqual([...f.timers.values()], [1000])
    if (reason === 'disabled') f.update({ permissionSignal: false })
    if (reason === 'hidden') {
      Object.defineProperty(f.document, 'hidden', { value: true, configurable: true })
      f.document.dispatchEvent(new f.window.Event('visibilitychange'))
    }
    if (reason === 'reduced') {
      f.motion.matches = true
      f.motion.dispatchEvent(new f.window.Event('change'))
    }
    if (reason === 'disposed') f.signal.dispose()
    assert.equal(f.timers.size, 0, reason)
    assert.equal(f.document.querySelector('[data-prts-permission-signal]'), null, reason)
  }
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
  f.fire(500)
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
  f.fire(500)
  f.update({ motion: 'reduced' })
  assert.ok(!f.visible())
  assert.equal(f.timers.size, 0)
})

test('another tab firing during the delay and modal dialogs suppress playback', t => {
  const f = mount(t, { signalMode: 'all' })
  f.running()
  f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
  f.fire(500)
  assert.ok(!f.visible())
  f.running(false)
  f.update({ signalCooldown: 0 })
  f.running()
  f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
  f.fire(500)
  assert.ok(!f.visible())
})

test('a successful probability draw always shows the eye without another random choice', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 35 }, .2)
  f.running()
  f.fire(500)
  assert.equal(f.rolls(), 2)
  assert.ok(f.document.querySelector('[data-prts-conversation-signal="gaze"] [data-prts-signal-eye]'))
  f.running(false)
  assert.ok(f.visible())
  f.fire(9000)
  assert.ok(!f.visible())
})

function showCaption(f) {
  f.running(false)
  f.running()
  f.fire(500)
  const caption = f.document.querySelector('[data-prts-signal-caption]')
  caption.dispatchEvent(new f.window.Event('animationstart'))
  return caption.textContent
}

test('only reaching eye contact consumes the greeting, and later lines avoid the last one across tabs', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, .75)
  f.running()
  f.fire(500)
  f.running(true, { kind: 'approval' })
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), null)
  assert.equal(showCaption(f), '好久不见。')
  assert.equal(f.rolls(), 2)
  const next = showCaption(f)
  assert.equal(next, '不过，我们总还是可以享受共事的时光，对吗？')
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), next)
  assert.notEqual(showCaption(f), next)
  f.window.localStorage.setItem('dsh.ui.prts.lastSignalLine', next)
  assert.notEqual(showCaption(f), next)
})

test('the disconnect is rare and cannot repeat even with storage disabled', t => {
  const options = { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }
  const f = mount(t, options, .0199)
  Object.defineProperty(f.window, 'localStorage', { get() { throw new Error('blocked') } })
  assert.equal(showCaption(f), '好久不见。')
  assert.equal(showCaption(f), '……暂时没办法借助PRTS来接入了。')
  assert.ok(f.document.querySelector('[data-prts-signal-disconnect]'))
  showCaption(f)
  assert.equal(f.document.querySelector('[data-prts-signal-disconnect]'), null)
  const normal = mount(t, options, [.5, .02, 0, .2, .5])
  showCaption(normal)
  assert.equal(showCaption(normal), '不准忘记我。')
})

test('the first greeting closes naturally, then 35% of endings lose the signal at a random time', t => {
  const ending = f => {
    const layer = f.document.querySelector('[data-prts-conversation-signal]')
    return [layer.hasAttribute('data-prts-signal-drop'), layer.hasAttribute('data-prts-signal-disconnect')]
  }
  for (const [roll, drop, disconnect] of [
    [.01999, false, true], [.02, true, false], [.36999, true, false], [.37, false, false],
  ]) {
    const rolls = [.5, roll, .5, drop ? .2 : .5, .5, .5]
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, rolls)
    assert.equal(showCaption(f), '好久不见。')
    assert.deepEqual(ending(f), [false, false])
    showCaption(f)
    assert.deepEqual(ending(f), [drop, disconnect])
    if (disconnect) {
      showCaption(f)
      assert.deepEqual(ending(f), [false, false])
    }
    f.fire(drop ? 6850 : 9000)
    assert.ok(!f.visible())
  }
})

test('ordinary drops skip the entire decode window and remove the layer after the last burst', t => {
  for (const [roll, time] of [[0, 2500], [.19999, 4499], [.2, 5850], [.6, 6675], [.99999, 7500]]) {
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, [.5, .25, .5, roll, .5])
    assert.equal(showCaption(f), '好久不见。')
    f.running(false)
    f.running()
    f.fire(500)
    const layer = f.document.querySelector('[data-prts-signal-drop]')
    assert.equal(layer.style.getPropertyValue('--prts-drop-at'), time + 'ms')
    assert.equal(!!layer.querySelector('[data-prts-signal-caption]'), time >= 5850)
    f.fire(time + 1000)
    assert.ok(!f.visible())
    assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), '好久不见。')
  }
})

test('finishing cancels pending starts, while a new turn replaces an unfinished farewell', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  f.running()
  f.running(false)
  assert.equal(f.timers.size, 0)
  f.running()
  f.fire(500)
  f.running(false)
  f.list.set({})
  assert.ok(f.visible())
  f.running()
  assert.ok(!f.visible())
  f.fire(500)
  assert.ok(f.visible())
  f.running(false)
  f.running(false, { kind: 'approval' })
  assert.ok(!f.visible())
  assert.equal(f.timers.size, 0)
})

test('all frequencies share a fixed start and the same independent repeat window', t => {
  for (const signalFrequency of [1, 15, 99, 100]) {
    for (const [offset, ms] of [[0, 0], [.5, 30_000], [.99999, 59_999]]) {
      const rolls = signalFrequency === 100 ? [offset] : [0, offset, 0]
      const f = mount(t, { signalMode: 'all', signalFrequency, signalCooldown: 0 }, rolls)
      f.running()
      f.advance(500)
      f.fire(500)
      assert.ok(f.visible())
      f.advance(9000)
      f.fire(9000)
      assert.ok(!f.visible())
      f.running()
      f.list.set({})
      f.advance(51_000 + ms)
      f.fire(51_000 + ms)
      assert.ok(f.visible())
      f.fire(9000)
      f.running()
      assert.equal(f.timers.size, 0)
      assert.equal(f.rolls(), signalFrequency === 100 ? 1 : 3)
    }
  }
})

test('only an actual appearance gets a second draw, using the latest frequency just once', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, [.5, .15])
  f.running()
  f.fire(500)
  f.advance(9000)
  f.fire(9000)
  f.update({ signalFrequency: 15 })
  f.advance(81_000)
  f.fire(81_000)
  assert.ok(!f.visible())
  assert.equal(f.rolls(), 2)
  f.update({ signalFrequency: 100 })
  f.running()
  assert.equal(f.timers.size, 0)
})

test('the chosen minimum shifts the repeat window without drawing a new offset', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100 }, .5)
  f.running()
  f.fire(500)
  f.advance(9000)
  f.fire(9000)
  for (const minutes of [30, 60, 5, 0]) {
    f.update({ signalCooldown: minutes })
    assert.deepEqual([...f.timers.values()], [(minutes || 1) * 60_000 + 21_000])
  }
  assert.equal(f.rolls(), 1)
  f.running(false)
  assert.equal(f.timers.size, 0)
  f.running()
  f.fire(500)
  assert.ok(f.visible())
})

test('switching away preserves only a future repeat, and a hidden or blocked repeat is not replayed', async t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, .5)
  f.running()
  f.fire(500)
  f.advance(9000)
  f.fire(9000)
  f.main.dataset.conversationSession = 'b'
  await Promise.resolve()
  assert.equal(f.timers.size, 0)
  f.advance(30_000)
  f.main.dataset.conversationSession = 'a'
  await Promise.resolve()
  assert.deepEqual([...f.timers.values()], [51_000])
  f.running(true, { kind: 'approval' })
  assert.equal(f.timers.size, 0)
  f.advance(55_000)
  f.running()
  assert.equal(f.timers.size, 0)
  assert.ok(!f.visible())
})

test('a repeat respects the shared cooldown and an open dialog', t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  for (const modal of [false, true]) {
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: modal ? 0 : 5 }, .5)
    f.running()
    f.fire(500)
    f.advance(9000)
    f.fire(9000)
    const delay = modal ? 81_000 : 321_000
    f.advance(delay)
    now += 9000 + delay
    if (modal) f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
    else f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
    f.fire(delay)
    assert.ok(!f.visible())
    assert.equal(f.timers.size, 0)
  }
})

test('loading a running session, delayed permissions and late timers never replay a missed start', t => {
  const f = mount(t, { late: true, signalFrequency: 100, permissionSignal: false }, .5)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  f.connect()
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.permission.set({ currentValue: 'workspace-write' })
  f.running()
  f.advance(1000)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  assert.equal(f.timers.size, 0)
  assert.equal(f.rolls(), 0)
  f.running(false)
  f.running()
  f.advance(1100)
  f.fire(500)
  assert.ok(!f.visible())
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignal'), null)
  f.running()
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.permission.set({ currentValue: 'workspace-write' })
  f.running()
  f.advance(350)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.fire(150)
  assert.ok(f.visible())
})

test('a delayed initial session list does not turn a page reload into a new run', t => {
  const f = mount(t, { late: true, signalMode: 'all', signalFrequency: 100 })
  f.list.set({ phase: 'pending' })
  f.connect()
  f.running()
  f.list.set({ phase: 'ready' })
  f.running()
  assert.equal(f.rolls(), 0)
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.running()
  f.fire(500)
  assert.ok(f.visible())
})

test('switching to a long-running session or lifting its cooldown cannot start the eye late', async t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100 })
  f.main.dataset.conversationSession = 'b'
  await Promise.resolve()
  f.running()
  f.advance(60_000)
  f.main.dataset.conversationSession = 'a'
  await Promise.resolve()
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
  f.running()
  f.advance(2000)
  f.update({ signalCooldown: 0 })
  assert.equal(f.timers.size, 0)
  assert.equal(f.rolls(), 0)
  f.running(false)
  f.running()
  f.fire(500)
  assert.ok(f.visible())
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

test('every run skips the probability draw and still observes permissions and cooldown', t => {
  const f = mount(t, { signalFrequency: 100, permissionSignal: false }, .999)
  f.running()
  assert.equal(f.timers.size, 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  assert.equal(f.rolls(), 0)
  f.fire(500)
  assert.ok(f.visible())
  f.fire(9000)
  f.running()
  assert.equal(f.timers.size, 1)
  f.running(false)
  f.running()
  assert.equal(f.timers.size, 0)
  f.update({ signalCooldown: 0 })
  f.fire(500)
  assert.ok(f.visible())
  f.running(false)
  f.running()
  f.fire(500)
  assert.ok(f.visible())
  f.running(false)
  f.update({ signalFrequency: 99 })
  f.running()
  assert.equal(f.timers.size, 0)
})

test('the isolated eye needs no image request and releases the scene on expiry or interruption', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, .95)
  f.running()
  f.fire(500)
  assert.equal(f.rolls(), 1)
  assert.ok(f.document.querySelector('[data-prts-conversation-signal="gaze"] [data-prts-signal-eye]'))
  assert.equal(f.document.querySelector('img'), null)
  f.fire(9000)
  assert.ok(!f.visible())
  f.running(false)
  f.running()
  f.fire(500)
  f.running(true, { kind: 'approval' })
  assert.equal(f.timers.size, 0)
  assert.ok(!f.visible())
})
