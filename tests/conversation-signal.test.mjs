import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { eyePose } from '../scripts/signal-eye.mjs'
import { LINES, DISCONNECT, renderCaption } from '../src/client/signal-lines.js'
import { signalEye } from '../src/client/signal-eye.js'
import { planEyeMotion } from '../src/client/eye-performance.js'
import { driftPlan } from '../src/client/signal-corruption.js'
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
  const events = store({ revision: 0 })
  const sessions = { list, binding: id => id === 'a' ? { eventSource: events, session: { projections: { faceOf: name => name === 'permissions' && permission } } } : undefined }
  let now = 0
  window.performance.now = () => now
  const timers = new Map()
  window.setTimeout = (fn, delay) => { timers.set(fn, delay); return fn }
  window.clearTimeout = fn => timers.delete(fn)
  let rolls = 0, ready = !options.late
  const signal = createConversationSignal({
    window, document, getSessionStatus: () => ready && status, getSessions: () => sessions,
    signalCss: options.signalCss,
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
  return { update, running, fire, visible, timers, permission, status, main, list, events, signal, document, motion, window,
    advance: ms => { now += ms }, rolls: () => rolls, connect: () => { ready = true; fire(1000) } }
}

test('normalization and reset keep full access and a half hour as defaults, and preserve zero', () => {
  const custom = normalizePreferences({ permissionSignal: false, signalMode: 'all', signalCooldown: 0 })
  assert.equal(custom.permissionSignal, false)
  assert.equal(custom.signalCooldown, 0)
  assert.equal(custom.signalMode, 'all')
  assert.equal(custom.signalMeanMinutes, 30)
  for (const signalMeanMinutes of [0, 15, 30, 60]) {
    assert.equal(normalizePreferences({ signalMeanMinutes }).signalMeanMinutes, signalMeanMinutes)
  }
  for (const signalMeanMinutes of [1, 3, 5, -1, '15', null]) {
    assert.equal(normalizePreferences({ signalMeanMinutes }).signalMeanMinutes, 30)
  }
  for (const p of [normalizePreferences({ signalMode: 'auto', signalCooldown: -5 }), resetPreferenceGroup(custom, 'accessibility')]) {
    assert.equal(p.permissionSignal, true)
    assert.equal(p.signalMode, 'full')
    assert.equal(p.signalCooldown, 30)
    assert.equal(p.signalFrequency, 15)
    assert.equal(p.signalMeanMinutes, 30)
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
  assert.ok([...f.timers.values()][0] > 30 * 60_000)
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
  const layout = t.mock.method(Math, 'random', () => .1)
  const burst = () => f.document.querySelector('[data-prts-permission-signal="conversation"]')
  const full = () => f.permission.set({ currentValue: 'danger-full-access' })
  f.window.localStorage.setItem('dsh.ui.prts.lastSignal', String(Date.now()))
  assert.equal(burst(), null)
  full()
  assert.equal(burst(), null)
  const [pending] = f.timers.keys()
  full()
  assert.ok(f.timers.has(pending))
  f.fire(250)
  const first = burst()
  assert.ok(first)
  const maps = node => Array.from(node.querySelectorAll('feImage'), image => image.getAttribute('href'))
  const initial = maps(first)
  assert.equal(new Set(initial).size, 3)
  assert.ok(initial.every(url => url.startsWith('data:image/svg+xml,')))
  layout.mock.mockImplementation(() => .9)
  assert.equal(first.querySelector('[data-prts-signal-eye]'), null)
  f.list.set({})
  full()
  assert.equal(burst(), first)
  assert.deepEqual(maps(first), initial)
  f.fire(2350)
  assert.equal(burst(), null)
  full()
  assert.equal(burst(), null)
  f.permission.set({ currentValue: 'workspace-write' })
  full()
  f.fire(250)
  assert.ok(burst())
  assert.notDeepEqual(maps(burst()), initial)
  f.update({ permissionSignal: false })
  assert.equal(burst(), null)
  assert.equal(f.timers.size, 0)
  assert.equal(f.permission.listeners.size, 0)
  f.update({ permissionSignal: true })
  assert.equal(burst(), null)
  assert.equal(f.rolls(), 0)
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), null)
})

test('light interference uses one short shift without tears, RGB separation or echoes', t => {
  const f = mount(t, { signalMode: 'off', permissionSignalLight: true })
  f.permission.set({ currentValue: 'danger-full-access' })
  f.fire(250)
  const layer = f.document.querySelector('[data-prts-permission-light]')
  assert.ok(layer)
  assert.equal(layer.querySelectorAll('filter').length, 1)
  assert.ok(layer.querySelector('filter[id$="-shift"]'))
  assert.equal(layer.querySelectorAll('feColorMatrix').length, 0)
  f.fire(220)
  assert.ok(!layer.isConnected)
  assert.equal(f.timers.size, 0)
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
  assert.deepEqual([...f.timers.values()], [250])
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
    assert.deepEqual([...f.timers.values()], [250])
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
  const f = mount(t, { signalMeanMinutes: 0, signalMode: 'all' }, .15)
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

test('idle preparation stays detached, batches image work and cancels with the turn', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalMeanMinutes: 0 })
  const idle = new Set(), images = []
  f.window.requestIdleCallback = fn => { idle.add(fn); return fn }
  f.window.cancelIdleCallback = fn => idle.delete(fn)
  f.window.Image = class { set src(url) { images.push(url) } }
  f.window.Element.prototype.animate = () => assert.fail('animation started before display')
  const warm = remaining => {
    assert.equal(idle.size, 1)
    const [fn] = idle
    idle.delete(fn)
    fn({ timeRemaining: () => remaining })
  }
  f.running()
  warm(30)
  warm(30)
  warm(0)
  assert.equal(images.length, 0)
  warm(30)
  assert.equal(images.length, 4)
  assert.ok(!f.visible())
  assert.equal(f.window.localStorage.length, 0)
  f.running(false)
  assert.equal(idle.size, 0)
  assert.equal(f.timers.size, 0)
  assert.ok(!f.visible())
})

test('a busy main thread can warm filters in bounded batches without starting the scene', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalMeanMinutes: 0 })
  let pending
  const images = new Set()
  f.window.requestIdleCallback = (fn, options) => {
    assert.ok(options.timeout > 0 && options.timeout < 500)
    pending = fn
    return fn
  }
  f.window.cancelIdleCallback = fn => { if (pending === fn) pending = undefined }
  f.window.Image = class { set src(url) { images.add(url) } }
  f.window.Element.prototype.animate = () => assert.fail('premature animation')
  f.running()
  for (let i = 0; i < 3; i++) {
    const before = images.size
    const fn = pending
    pending = undefined
    fn({ didTimeout: true, timeRemaining: () => 0 })
    assert.ok(images.size - before <= 8)
  }
  assert.ok(images.size > 0)
  assert.deepEqual([...f.timers.values()], [500])
  assert.ok(!f.visible())
  assert.equal(f.window.localStorage.length, 0)
  f.running(false)
  assert.equal(pending, undefined)
  assert.equal(f.timers.size, 0)
})

test('relay and long caption retiming share a single animation snapshot', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalMeanMinutes: 0 }, [.4, .65])
  f.window.localStorage.setItem('dsh.ui.prts.lastSignalLine', LINES[0].text)
  const reads = []
  f.window.Element.prototype.getAnimations = function () { reads.push(this); return [] }
  f.running()
  f.fire(500)
  const layer = f.document.querySelector('[data-prts-signal-relay]')
  assert.ok(layer)
  assert.deepEqual(reads, [layer])
})

test('an idle scene rechecks the previous line across tabs before the first paint', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalMeanMinutes: 0 }, .75)
  let warm
  f.window.requestIdleCallback = fn => { warm = fn; return 1 }
  f.window.cancelIdleCallback = () => { warm = undefined }
  f.running()
  warm({ timeRemaining: () => 30 })
  f.window.localStorage.setItem('dsh.ui.prts.lastSignalLine', '好久不见。')
  f.fire(500)
  assert.equal(f.document.querySelector('[data-prts-signal-caption]').textContent, LINES[5].text)
})

test('all eight captions keep their phrasing, pauses and final pupil cue on the same clock', () => {
  const { window } = new JSDOM()
  const expected = [
    '[好久]不见。', '[不准]忘记[我]。', '[等我]。你也要[等我]。', '[我们]也一样能[再]见面。',
    '但是很[可惜]……\n你已经[不记得]了，对吗？', '不过，[我们]总还是可以\n享受[共事]的时光，对吗？',
    '你[一直]都相信[我]。', '……[暂时]没办法借助[PRTS]来接入了。',
  ]
  const lines = [...LINES, DISCONNECT]
  assert.equal(lines.length, expected.length)
  for (const [i, line] of lines.entries()) {
    const caption = renderCaption(window.document, line)
    const spans = [...caption.querySelectorAll('span')]
    const marked = [...caption.firstChild.children].map(node => {
      if (node.tagName === 'BR') return '\n'
      return node.hasAttribute('data-prts-stress') ? '[' + node.textContent + ']' : node.textContent
    }).join('').replaceAll('][', '')
    assert.equal(marked, expected[i])
    assert.equal(caption.textContent, line.text)
    const starts = spans.map(span => parseFloat(span.style.getPropertyValue('--prts-letter-start')))
    const duration = parseFloat(caption.style.getPropertyValue('--prts-code-time'))
    const pauses = [{}, {}, { 3: 200 }, {}, { 7: 300, 15: 100 },
      { 3: 100, 10: 200, 18: 100 }, {}, { 2: 300 }][i]
    assert.equal(starts[0], 0)
    for (let j = 1; j < starts.length; j++) {
      assert.equal(starts[j] - starts[j - 1], 80 + (pauses[j] ?? 0), line.text)
    }
    assert.equal(starts.at(-1) + duration, line.decodeTime)
    assert.equal(line.decodeTime, [480, 560, 1000, 880, 1920, 2160, 720, 1820][i])
    const finalAccent = spans.findLastIndex((span, j) => span.hasAttribute('data-prts-stress')
      && !spans[j-1]?.hasAttribute('data-prts-stress'))
    const reveal = 4500 + (starts[finalAccent] + duration)
    if (i) assert.ok(planEyeMotion({ line }).pupil.some(([t]) => t === reveal))
  }
  window.close()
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

test('static eye paths match the five-degree gaze when SVG path animation is unavailable', () => {
  const eye = JSDOM.fragment(signalEye(false))
  const { opacity, ...paths } = eyePose()
  for (const [part, d] of Object.entries(paths)) {
    assert.equal(eye.querySelector(`[data-prts-eye-${part}]`).getAttribute('d'), d, part)
  }
})

test('both lids round the inner corner and meet along the entire blink', () => {
  const points = path => path.match(/-?[\d.]+ -?[\d.]+/g).map(pair => pair.split(' ').map(Number))
  for (const pose of [eyePose(), eyePose({ smile: 1 }), eyePose({ lift: 23 })]) {
    const arc = points(pose.opening)
    const [x, y] = arc[0]
    // The two handles share a vertical tangent at the tear lake.
    assert.equal(arc[1][0], x)
    assert.equal(arc.at(-2)[0], x)
    assert.ok(arc[1][1] < y && arc.at(-2)[1] > y)
    assert.deepEqual(points(pose.lash).slice(0, (arc.length + 1) / 2), arc.slice(0, (arc.length + 1) / 2))
  }
  const closed = points(eyePose({ open: 0 }).opening)
  assert.deepEqual(closed, closed.slice().reverse())
})

test('each gaze varies the shape, timing and recovery of missing rows', () => {
  const takes = [4, 105, 1012, 65737].map(seed => driftPlan(9000, 9000, false, seed))
  assert.deepEqual(takes[1], driftPlan(9000, 9000, false, 105))
  const shapes = new Set(), timings = new Set(), endings = new Set()
  for (const { frames, defs } of takes) {
    const gaps = [...defs.matchAll(/<clipPath id="prts-gap-[^"]+"><path clip-rule="evenodd" d="([^"]+)"/g)]
    const peaks = frames.filter(f => f.filter !== 'none')
    assert.equal(gaps.length, peaks.length)
    const clips = [...defs.matchAll(/<clipPath id="([^"]+)"/g)].map(match => 'url(#' + match[1] + ')')
    assert.deepEqual(new Set(clips), new Set(frames.map(f => f.clipPath).filter(clip => clip !== 'none')))
    for (const [, path] of gaps) {
      assert.ok(!shapes.has(path))
      shapes.add(path)
    }
    timings.add(peaks.map(f => f.offset).join())
    for (const [i, f] of frames.entries()) {
      if (f.filter !== 'none') endings.add(frames[i + 1].clipPath === 'none' ? 'clear' : 'partial')
      if (f.clipPath.includes('relapse')) endings.add('relapse')
    }
  }
  assert.equal(timings.size, takes.length)
  assert.deepEqual(endings, new Set(['clear', 'partial', 'relapse']))
})

test('roughly four in ten breaks carry a few scan lines across the resting pupil', () => {
  let total = 0, deep = 0
  for (let seed = 0; seed < 100; seed++) {
    const { defs } = driftPlan(9000, 9000, false, seed * 1000003)
    for (const [, phase, path] of defs.matchAll(/id="prts-(gap|mend|relapse)-[^"]+"><path clip-rule="evenodd" d="([^"]+)"/g)) {
      // Count full runs before the small surviving fragments are put back.
      let rows = 0
      for (const [, x, tip, height] of path.matchAll(/M(\d+) \d+H(\d+)v(\d+)H/g)) {
        if (Math.min(x, tip) < 296 && Math.max(x, tip) > 296) rows += Number(height)
      }
      if (phase !== 'gap') assert.equal(rows, 0)
      else {
        total++
        if (rows) deep++
        assert.ok(rows <= 15)
      }
    }
  }
  assert.ok(total > 1000)
  assert.ok(deep / total > .35 && deep / total < .45)
})

test('colour separation follows the same cut and expires before the next clear frame', () => {
  let trailing = 0
  for (const seed of [4, 105, 1012, 65737]) {
    const { frames, chroma, defs } = driftPlan(9000, 9000, false, seed)
    const peaks = frames.filter(f => f.filter !== 'none')
    assert.equal(chroma.length, peaks.length * 2 + 2)
    for (const [i, peak] of peaks.entries()) {
      const [start, end] = chroma.slice(1 + i * 2, 3 + i * 2)
      assert.equal(start.offset, peak.offset)
      assert.equal(start.filter, peak.filter.replace('drift-', 'chroma-'))
      assert.ok(defs.includes('id="' + start.filter.slice(5, -1) + '"'))
      assert.equal(end.filter, 'none')
      const next = frames.find(f => f.offset > peak.offset)
      const clear = frames.find(f => f.offset > peak.offset && f.clipPath === 'none')
      assert.ok(end.offset >= next.offset && end.offset <= clear.offset)
      const lag = Math.round((end.offset - next.offset) * 9000)
      assert.ok(lag <= 63)
      if (lag > 0) trailing++
    }
  }
  assert.ok(trailing > 0)
})

test('transcript tears follow actual missing rows and leave blinks and recognition clear', () => {
  const { beats } = planEyeMotion({ kind: 'double', random: () => .5 })
  let local = 0, partial = 0, full = 0, lingering = 0
  for (let seed = 1; seed <= 50; seed++) {
    const { frames, defs, bursts } = driftPlan(9000, 9000, false, seed * 1000003, beats)
    local += frames.filter(f => f.filter !== 'none').length - bursts.length
    for (const { start, peakEnd, end, rows, side, power } of bursts) {
      const peak = frames.find(f => f.offset === start / 9000 && f.filter !== 'none')
      assert.ok(peak.clipPath.includes(side < 0 ? 'gap-left' : 'gap-right'))
      const gap = defs.split('id="' + peak.clipPath.slice(5, -1) + '"')[1].split('</clipPath>')[0]
      assert.ok(rows.length >= 1 && rows.length <= 2)
      for (const { x, y, height } of rows) {
        if (x !== undefined) {
          assert.ok(gap.includes(`M${side < 0 ? 0 : 640} ${y}H${x}v${height}H`))
        } else {
          assert.ok(power >= 62)
          assert.ok([...gap.matchAll(/M(\d+) (\d+)H(\d+)v(\d+)H/g)].some(([, a, top, b, h]) =>
            +top === y && +h === height && Math.min(a, b) < 296 && Math.max(a, b) > 296))
        }
      }
      if (rows[0].x === undefined) full++
      else partial++
      const clear = frames.findIndex(f => f.offset > peak.offset && f.clipPath === 'none')
      const lag = Math.round(end - frames[clear].offset * 9000)
      assert.ok(start < peakEnd && peakEnd <= end && lag >= 0 && lag <= 59)
      if (lag > 0) lingering++
      assert.ok(end / 9000 <= frames[clear + 1].offset)
      assert.ok(end <= 4310 || start >= 4800)
      for (const beat of beats) assert.ok(end <= beat.start || start >= beat.release + (beat.end - beat.release) * .45)
    }
  }
  assert.ok(local > 0 && partial > full && full > 0 && lingering > 0)
})

test('linked rows switch sides with relay cuts and pause during both forms of reconnection', () => {
  const relay = driftPlan(9000, 9000, true, 4).bursts.filter(b => b.start >= 5360 && b.start < 6360)
  assert.deepEqual(relay.map(b => [b.start, b.end, b.side]), [
    [5360, 5420, 1], [5420, 5500, -1], [5500, 5580, 1],
    [6100, 6170, -1], [6170, 6260, 1], [6260, 6330, -1],
  ])
  for (const [at, span] of [[2900, 1000], [5850, 1000], [6930, 360]]) {
    const { bursts } = driftPlan(9000, at, false, 4, [], span)
    const losses = bursts.filter(b => b.end > at)
    const percent = t => Math.round((t - at) / span * 100)
    assert.deepEqual(losses.map(b => [percent(b.start), percent(b.end), b.side]),
      [[0, 14, -1], [38, 48, 1], [48, 54, -1], [59, 70, 1]])
    for (const { rows, side } of losses) assert.ok(rows.every(row => side * (row.x - 320) > 60))
  }
})

test('random edge breaks yield to eye contact, crossover and signal loss', () => {
  for (let seed = 0; seed < 50; seed++) {
    for (const [lossAt, relay] of [[9000, true], [2500 + seed * 39, false], [5850 + seed * 33, false]]) {
      const { frames } = driftPlan(9000, lossAt, relay, seed)
      for (let i = 0; i < frames.length - 1; i++) {
        const start = Math.round(frames[i].offset * 9000)
        const end = Math.round(frames[i + 1].offset * 9000)
        assert.ok(start < end)
        if (frames[i].clipPath === 'none') continue
        assert.ok(end <= lossAt)
        assert.ok(end <= 4310 || start >= 4800)
        if (relay) assert.ok(end <= 5360 || start >= 6360)
      }
    }
  }
})

test('the relay puts an independently animated eye behind the animated foreground', () => {
  const eye = JSDOM.fragment(signalEye(true))
  const [back, front] = eye.querySelector('[data-prts-eye-feed]').children
  assert.ok(back.matches('[data-prts-amiya-eye][visibility="hidden"]'))
  assert.ok(back.querySelector('[clip-path="url(#prts-amiya-opening)"] [data-prts-amiya-iris]'))
  assert.ok(front.matches('[data-prts-priestess-eye]'))
  assert.ok(front.querySelector('[clip-path="url(#prts-eye-opening)"] [data-prts-eye-iris]'))
  assert.notEqual(back.querySelector('#prts-amiya-opening path').getAttribute('d'),
    eye.querySelector('[data-prts-eye-opening]').getAttribute('d'))
})

test('after the greeting, the 8% relay, 35% signal loss and 2% disconnect are mutually exclusive', t => {
  const ending = f => {
    const layer = f.document.querySelector('[data-prts-conversation-signal]')
    const relay = layer.hasAttribute('data-prts-signal-relay')
    assert.equal(layer.querySelectorAll('[data-prts-amiya-eye]').length, relay ? 1 : 0)
    assert.equal(layer.querySelectorAll('[data-prts-relay-bands]').length, relay && layer.animate ? 1 : 0)
    assert.equal(layer.querySelectorAll('[data-prts-priestess-eye]').length, relay ? 1 : 0)
    const drop = layer.hasAttribute('data-prts-signal-drop')
    const disconnect = layer.hasAttribute('data-prts-signal-disconnect')
    assert.equal(layer.querySelectorAll('clipPath[id^="prts-loss-"]').length, drop || disconnect ? 5 : 0)
    assert.equal(layer.querySelectorAll('clipPath[id^="prts-acquire-"]').length, 4)
    assert.equal(layer.querySelectorAll('[data-prts-eye-delayed][href="#prts-iris-art"]').length, 2)
    assert.equal(layer.querySelectorAll('#prts-row-shift').length, drop || disconnect ? 1 : 0)
    assert.equal(layer.querySelectorAll('#prts-edge-break').length, relay ? 1 : 0)
    assert.equal(layer.querySelectorAll('[data-prts-lash-noise]').length, relay ? 0 : 1)
    for (const side of ['front', 'back']) {
      assert.equal(layer.querySelectorAll(`clipPath[id^="prts-${side}-"]`).length, relay ? 5 : 0)
    }
    return [drop, disconnect, relay]
  }
  for (const [roll, drop, disconnect, relay] of [
    [.01999, false, true, false], [.02, true, false, false], [.36999, true, false, false],
    [.37, false, false, true], [.44999, false, false, true], [.45, false, false, false],
  ]) {
    const rolls = [.5, roll, .25, drop ? .2 : .5, .5, .5]
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, rolls)
    assert.equal(showCaption(f), '好久不见。')
    assert.deepEqual(ending(f), [false, false, false])
    showCaption(f)
    assert.deepEqual(ending(f), [drop, disconnect, relay])
    if (disconnect) {
      showCaption(f)
      assert.deepEqual(ending(f), [false, false, false])
    }
    f.fire(drop ? 8500 : 9000)
    assert.ok(!f.visible())
  }
})

test('ordinary drops skip the entire decode window and remove the layer after the last burst', t => {
  for (const [roll, time] of [[0, 2500], [.19999, 4499], [.2, 7500], [.6, 7700], [.99999, 7900]]) {
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, [.5, .25, .25, roll, .5])
    assert.equal(showCaption(f), '好久不见。')
    f.running(false)
    f.running()
    f.fire(500)
    const layer = f.document.querySelector('[data-prts-signal-drop]')
    assert.equal(layer.style.getPropertyValue('--prts-drop-at'), time + 'ms')
    assert.equal(!!layer.querySelector('[data-prts-signal-caption]'), time >= 4500)
    f.fire(time + 1000)
    assert.ok(!f.visible())
    assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignalLine'), '好久不见。')
  }
})

test('long captions have two full seconds before a fade, relay exit or either kind of loss', t => {
  const options = { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }
  for (const [pick, line] of [[.55, LINES[4]], [.75, LINES[5]]]) {
    for (const roll of [.2, .4, .8]) {
      const f = mount(t, options, [.5, roll, pick, .2, .5])
      showCaption(f)
      assert.equal(showCaption(f), line.text)
      const layer = f.document.querySelector('[data-prts-conversation-signal]')
      const end = 4500 + line.decodeTime + 2000
      assert.equal(layer.hasAttribute('data-prts-signal-relay'), roll === .4)
      assert.equal(layer.style.getPropertyValue(roll === .2 ? '--prts-drop-at' : '--prts-caption-end'), end + 'ms')
      f.fire(end + (roll === .2 ? 1000 : 1500))
      assert.ok(!f.visible())
    }
  }
  const f = mount(t, options, [.5, .01, .5])
  showCaption(f)
  assert.equal(showCaption(f), DISCONNECT.text)
  const layer = f.document.querySelector('[data-prts-signal-disconnect]')
  assert.equal(layer.style.getPropertyValue('--prts-drop-at'), '8320ms')
  f.fire(10390)
  assert.ok(!f.visible())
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

function turnEvent(f, type, turn, kind = 'append') {
  f.events.set({ change: { kind, entries: [{ type: 'event', event: { type, data: { turn } } }] } })
}

test('consecutive turns each get a start even when the driver stays running', t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  f.running()
  f.advance(100)
  turnEvent(f, 'turn/start', 1)
  f.fire(500)
  f.advance(9000)
  f.fire(9000)
  turnEvent(f, 'turn/end', 1)
  assert.equal(f.timers.size, 0)
  turnEvent(f, 'turn/start', 2)
  f.fire(500)
  assert.ok(f.visible())
  turnEvent(f, 'turn/end', 2)
  assert.ok(f.visible())
  turnEvent(f, 'turn/start', 3)
  assert.ok(!f.visible())
  f.fire(500)
  assert.ok(f.visible())
  assert.equal(f.rolls(), 3)
  f.signal.dispose()
  assert.equal(f.events.listeners.size, 0)
})

test('turn notifications do not reroll misses or play historical and duplicate starts', t => {
  const f = mount(t, { signalMeanMinutes: 0, signalMode: 'all', signalFrequency: 50, signalCooldown: 0 }, [.8, .1, .5])
  turnEvent(f, 'turn/start', 6)
  f.running()
  turnEvent(f, 'turn/start', 6)
  turnEvent(f, 'turn/start', 6)
  turnEvent(f, 'turn/start', 1, 'prepend')
  turnEvent(f, 'turn/start', 6, 'replace')
  turnEvent(f, 'step/start', 6)
  assert.equal(f.rolls(), 1)
  assert.equal(f.timers.size, 0)
  turnEvent(f, 'turn/start', 7)
  f.fire(500)
  assert.ok(f.visible())
  assert.equal(f.rolls(), 2)
})

test('a running baseline stays quiet until the next live turn and keeps permission and interval checks', t => {
  const f = mount(t, { late: true, signalFrequency: 100, permissionSignal: false })
  f.running()
  f.connect()
  turnEvent(f, 'turn/start', 1, 'replace')
  turnEvent(f, 'step/start', 1)
  turnEvent(f, 'turn/end', 1)
  turnEvent(f, 'turn/start', 2)
  assert.equal(f.timers.size, 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.fire(500)
  assert.ok(f.visible())
  turnEvent(f, 'turn/end', 2)
  turnEvent(f, 'turn/start', 3)
  assert.ok([...f.timers.values()][0] > 30 * 60_000)
  assert.ok(!f.visible())
  f.update({ signalMode: 'off' })
  assert.equal(f.events.listeners.size, 0)
})

test('remounting the same conversation keeps its selected start and visible scene', async t => {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 })
  f.running()
  const replacement = f.main.cloneNode(true)
  f.main.replaceWith(replacement)
  await Promise.resolve()
  f.fire(500)
  assert.ok(f.visible())
  replacement.replaceWith(f.main)
  await Promise.resolve()
  assert.ok(f.visible())
  assert.equal(f.rolls(), 1)
})

function timeRun(t, options, rolls = .5) {
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0, ...options }, rolls)
  t.mock.method(Date, 'now', () => 10_000_000 + f.window.performance.now())
  f.tick = ms => { f.advance(ms); f.fire(ms) }
  return f
}

const median = minutes => Math.round(Math.LN2 * minutes * 60_000)

test('late opening timers can still start just before the five-second deadline', t => {
  const f = timeRun(t, { signalMeanMinutes: 0 })
  f.running()
  f.advance(4999)
  f.fire(500)
  assert.ok(f.visible())
})

test('approvals preserve one opening draw and the original start time', t => {
  const f = timeRun(t, { signalFrequency: 50, signalMeanMinutes: 0 }, [.1, .9])
  f.running()
  f.advance(100)
  f.running(true, { kind: 'approval' })
  f.advance(100)
  f.running()
  assert.deepEqual([...f.timers.values()], [300])
  f.running(true, { kind: 'approval' })
  f.advance(1700)
  f.running()
  f.tick(0)
  assert.ok(f.visible())
  assert.equal(f.rolls(), 1)
  f.running(true, { kind: 'approval' })
  f.running()
  assert.ok(!f.visible())
  assert.equal(f.timers.size, 0)
})

test('a blocked opening expires once and leaves recurring appearances available', async t => {
  const f = timeRun(t, { signalMeanMinutes: 15 })
  f.running()
  f.running(true, { kind: 'approval' })
  f.advance(2200)
  f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
  f.running()
  f.tick(0)
  assert.ok(!f.visible())
  f.tick(2800)
  f.document.querySelector('dialog').remove()
  await Promise.resolve()
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignal'), null)
  assert.deepEqual([...f.timers.values()], [median(15)])
  f.tick(median(15))
  assert.ok(f.visible())
})

test('leaving the conversation or ending the turn discards a deferred opening', async t => {
  const f = timeRun(t, { signalMeanMinutes: 0 })
  const hide = hidden => {
    Object.defineProperty(f.document, 'hidden', { value: hidden, configurable: true })
    f.document.dispatchEvent(new f.window.Event('visibilitychange'))
  }
  hide(true)
  f.running()
  hide(false)
  assert.equal(f.timers.size, 0)
  for (const reason of ['hidden', 'switch', 'ended']) {
    f.running(false)
    f.running()
    f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
    f.tick(500)
    if (reason === 'hidden') {
      hide(true)
      hide(false)
    } else if (reason === 'switch') {
      f.main.dataset.conversationSession = 'b'
      await Promise.resolve()
      f.main.dataset.conversationSession = 'a'
      await Promise.resolve()
    } else turnEvent(f, 'turn/end', 1)
    f.document.querySelector('dialog').remove()
    await Promise.resolve()
    assert.ok(!f.visible(), reason)
    assert.equal(f.timers.size, 0, reason)
  }
})

test('the initial draw and recurring exponential waits are independent, without a count limit', t => {
  const f = timeRun(t, { signalFrequency: 1 }, [.5, .5, .5, .5, .5])
  f.running()
  assert.equal(f.rolls(), 2)
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignal'), null)
  f.tick(median(30))
  for (let i = 0; i < 3; i++) {
    assert.ok(f.visible())
    f.tick(9000)
    f.running()
    f.list.set({})
    assert.equal(f.rolls(), i + 3)
    if (i < 2) f.tick(median(30) - 9000)
  }
  turnEvent(f, 'turn/end', 1)
  assert.equal(f.timers.size, 0)
})

test('mean changes restart the wait, initial probability changes leave it intact and off cancels it', t => {
  const f = timeRun(t, { signalCooldown: 5 })
  f.running()
  f.tick(500)
  f.tick(9000)
  for (const minutes of [30, 60, 15]) {
    f.update({ signalMeanMinutes: minutes })
    assert.deepEqual([...f.timers.values()], [291_000 + median(minutes)])
  }
  f.update({ signalFrequency: 1 })
  assert.equal(f.rolls(), 3)
  f.update({ signalCooldown: 0 })
  assert.deepEqual([...f.timers.values()], [median(15)])
  f.update({ signalMeanMinutes: 0 })
  f.running()
  assert.equal(f.timers.size, 0)
  f.update({ signalMeanMinutes: 30 })
  f.tick(median(30))
  assert.ok(f.visible())
  f.running(false)
  f.tick(9000)
  assert.equal(f.timers.size, 0)
})

test('a short absence preserves the remaining wait and missing an arrival draws a fresh wait', async t => {
  const f = timeRun(t, {}, [.5, .25, .75])
  f.running()
  f.tick(500)
  f.tick(9000)
  f.main.dataset.conversationSession = 'b'
  await Promise.resolve()
  assert.equal(f.timers.size, 0)
  f.advance(30_000)
  f.main.dataset.conversationSession = 'a'
  await Promise.resolve()
  assert.deepEqual([...f.timers.values()], [median(30) - 39_000])
  f.running(true, { kind: 'approval' })
  assert.equal(f.timers.size, 0)
  f.advance(median(30))
  f.running()
  assert.ok(!f.visible())
  f.tick(Math.round(-Math.log(.75) * 1_800_000))
  assert.ok(f.visible())
})

test('shared cooldown delays a new turn and moves its next arrival when another tab shows the eye', t => {
  const f = timeRun(t, { signalCooldown: 5 })
  const key = 'dsh.ui.prts.lastSignal'
  f.window.localStorage.setItem(key, String(Date.now()))
  f.running()
  assert.deepEqual([...f.timers.values()], [300_000 + median(30)])
  f.advance(60_000)
  f.window.localStorage.setItem(key, String(Date.now()))
  f.window.dispatchEvent(new f.window.StorageEvent('storage', { key }))
  assert.equal(f.rolls(), 2)
  f.tick(300_000 + median(30))
  assert.ok(f.visible())
  f.tick(9000)
  f.window.localStorage.setItem(key, String(Date.now() + 300_000 + median(30) - 9000))
  f.tick(300_000 + median(30) - 9000)
  assert.ok(!f.visible())
  assert.deepEqual([...f.timers.values()], [300_000 + median(30)])
})

test('a modal blocks an arrival without consuming cooldown or suppressing future appearances', t => {
  const f = timeRun(t, { signalFrequency: 1 })
  f.running()
  f.document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>')
  f.tick(median(30))
  assert.ok(!f.visible())
  assert.equal(f.window.localStorage.getItem('dsh.ui.prts.lastSignal'), null)
  f.document.querySelector('dialog').remove()
  f.tick(median(30))
  assert.ok(f.visible())
})

test('a wait shorter than the current animation never overlaps or queues another scene', t => {
  const f = timeRun(t, {}, [0, .5])
  f.running()
  f.tick(500)
  f.tick(9000)
  assert.ok(!f.visible())
  assert.deepEqual([...f.timers.values()], [median(30)])
})

test('loading a running session, delayed permissions and late timers never replay a missed start', t => {
  const f = mount(t, { signalMeanMinutes: 0, late: true, signalFrequency: 100, permissionSignal: false }, .5)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  f.connect()
  assert.equal(f.timers.size, 0)
  f.running(false)
  f.permission.set({ currentValue: 'workspace-write' })
  f.running()
  f.advance(5000)
  f.permission.set({ currentValue: 'danger-full-access' })
  f.running()
  assert.equal(f.timers.size, 0)
  assert.equal(f.rolls(), 0)
  f.running(false)
  f.running()
  f.advance(5000)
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
  const f = mount(t, { signalMeanMinutes: 0, late: true, signalMode: 'all', signalFrequency: 100 })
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
  const f = mount(t, { signalMeanMinutes: 0, signalMode: 'all', signalFrequency: 100 })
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
  f.advance(5000)
  f.update({ signalCooldown: 0 })
  assert.equal(f.timers.size, 0)
  assert.equal(f.rolls(), 0)
  f.running(false)
  f.running()
  f.fire(500)
  assert.ok(f.visible())
})

test('the previous five percent setting keeps its threshold', t => {
  const f = mount(t, { signalMeanMinutes: 0, signalMode: 'all', signalFrequency: 5 }, .05)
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
  const f = mount(t, { signalMeanMinutes: 0, signalFrequency: 100, permissionSignal: false }, .999)
  f.running()
  assert.equal(f.timers.size, 0)
  f.permission.set({ currentValue: 'danger-full-access' })
  assert.equal(f.rolls(), 0)
  f.fire(500)
  assert.ok(f.visible())
  f.fire(9000)
  f.running()
  assert.equal(f.timers.size, 0)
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

test('a browser without constructable sheets keeps the scene and its styles together until cancellation', t => {
  const signalCss = ':host { display: contents; }'
  const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCss })
  f.running()
  f.fire(500)
  const host = f.document.querySelector('[data-prts-signal-host]')
  assert.equal(host.shadowRoot.querySelector('style').textContent, signalCss)
  assert.ok(host.shadowRoot.querySelector('[data-prts-signal-eye]'))
  assert.equal(f.document.querySelector('[data-prts-signal-eye]'), null)
  f.running(true, { kind: 'approval' })
  assert.equal(host.isConnected, false)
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

test('only a relay mounts the second iris plate, with an independent pupil under the glints', () => {
  assert.doesNotMatch(signalEye(false), /data-prts-amiya-/)
  const eye = JSDOM.fragment(signalEye(true))
  const iris = eye.querySelector('[data-prts-amiya-focus] [data-prts-amiya-iris]')
  assert.ok(iris.querySelector('image[clip-path="url(#prts-amiya-bound)"]'))
  assert.ok(iris.querySelector('[data-prts-amiya-pupil] + [data-prts-amiya-light]'))
  assert.equal(iris.querySelector('[data-prts-eye-glint]'), null)
  const ids = Array.from(eye.querySelectorAll('[id]'), node => node.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('a returning greeting uses the same single eye for natural endings, drops and relays', t => {
  for (const roll of [.2, .4, .45, .99]) {
    const f = mount(t, { signalMode: 'all', signalFrequency: 100, signalCooldown: 0 }, [roll, 0, .5, .5])
    f.window.localStorage.setItem('dsh.ui.prts.lastSignalLine', '不准忘记我。')
    assert.equal(showCaption(f), '好久不见。')
    const eye = f.document.querySelector('[data-prts-signal-eye]')
    assert.equal(eye.getAttribute('viewBox'), '0 0 640 300')
    assert.equal(eye.querySelectorAll('[data-prts-eye-drift] [data-prts-eye-iris]').length, 1)
    assert.equal(eye.querySelectorAll('[data-prts-amiya-eye]').length, roll === .4 ? 1 : 0)
  }
})
