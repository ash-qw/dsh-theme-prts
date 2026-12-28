import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

import {
  configureSessionLifeline,
  createSessionLifelineAnimator,
  createSessionLifelinePath,
} from '../src/client/session-lifeline.js'

test('models a continuous three-strand flow with fixed endpoints', () => {
  const geometry = { start: 40, end: 228, baseline: 33, lift: 5.4 }
  const back = createSessionLifelinePath(geometry, 2.4, 1, -1)
  const core = createSessionLifelinePath(geometry, 2.4, 1, 0)
  const front = createSessionLifelinePath(geometry, 2.4, 1, 1)
  const later = createSessionLifelinePath(geometry, 6.7, 1, 0)
  const straight = createSessionLifelinePath(geometry, 2.4, 0, 0)
  for (const path of [back, core, front, later, straight]) {
    assert.match(path, /^M 40 33 C /)
    assert.match(path, / 228 33$/)
    assert.equal((path.match(/ C /g) || []).length, 8)
    assert.equal((path.match(/ L /g) || []).length, 0)
  }
  assert.equal(new Set([back, core, front]).size, 3)
  assert.notEqual(core, later)
  const yCoordinates = straight.match(/-?\d+(?:\.\d+)?/g).map(Number).filter((_value, index) => index % 2 === 1)
  assert.ok(yCoordinates.every(value => value === 33))
})

test('deforms a fixed filament only while the selected session is active and visible', async () => {
  const dom = new JSDOM(`<!doctype html><html data-prts-motion="full" data-prts-session-flow-speed="2"><body>
    <div id="row" aria-selected="true"><svg><g id="lifeline">
      <path data-prts-session-lifeline-filament="back"></path>
      <path data-prts-session-lifeline-filament="core"></path>
      <path data-prts-session-lifeline-filament="front"></path>
    </g></svg></div>
  </body></html>`, { pretendToBeVisual: true })
  const { document } = dom.window
  const row = document.querySelector('#row')
  const lifeline = document.querySelector('#lifeline')
  const filaments = Array.from(lifeline.querySelectorAll('[data-prts-session-lifeline-filament]'))
  configureSessionLifeline(lifeline, { start: 20, end: 68, baseline: 31, lift: 5 })

  let frameId = 0
  const frames = new Map()
  const mediaListeners = new Set()
  const media = {
    matches: false,
    addEventListener: (_type, listener) => mediaListeners.add(listener),
    removeEventListener: (_type, listener) => mediaListeners.delete(listener),
  }
  const window = {
    MutationObserver: dom.window.MutationObserver,
    requestAnimationFrame(callback) {
      const id = ++frameId
      frames.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      frames.delete(id)
    },
    matchMedia: () => media,
  }
  const runFrame = time => {
    const entry = frames.entries().next().value
    assert.ok(entry, 'expected a scheduled animation frame')
    const [id, callback] = entry
    frames.delete(id)
    callback(time)
  }

  const animator = createSessionLifelineAnimator({ document, window })
  animator.start()
  animator.setTarget(row, lifeline)
  assert.equal(frames.size, 1)
  const initialPaths = filaments.map(filament => filament.getAttribute('d'))
  assert.ok(initialPaths.every(path => /^M .* C /.test(path)))
  runFrame(0)
  runFrame(50)
  assert.notDeepEqual(filaments.map(filament => filament.getAttribute('d')), initialPaths)
  assert.equal(filaments[1].getAttribute('d'), createSessionLifelinePath({ start: 20, end: 68, baseline: 31, lift: 5 }, 2.5, 1, 0))
  assert.equal(lifeline.getAttribute('data-prts-lifeline-baseline'), '31')
  assert.equal(lifeline.getAttribute('data-prts-lifeline-lift'), '5')

  document.documentElement.dataset.prtsSessionFlow = 'off'
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  assert.equal(frames.size, 0, 'disabling the setting suspends the flow')
  document.documentElement.dataset.prtsSessionFlow = 'on'
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  assert.equal(frames.size, 1, 're-enabling the setting resumes the flow')

  animator.setScrolling(true)
  assert.equal(frames.size, 0, 'scrolling pauses frame updates')
  row.dispatchEvent(new dom.window.Event('pointerenter'))
  row.dispatchEvent(new dom.window.Event('pointerleave'))
  assert.equal(frames.size, 0, 'passing over the current row does not restart its animation')
  animator.setScrolling(false)
  assert.equal(frames.size, 1)

  const menuPaths = filaments.map(filament => filament.getAttribute('d'))
  row.setAttribute('data-prts-row-menu-open', '')
  animator.refreshMotion()
  assert.equal(frames.size, 0, 'an open row menu suspends decorative SVG mutations')
  assert.deepEqual(filaments.map(filament => filament.getAttribute('d')), menuPaths)
  row.dispatchEvent(new dom.window.Event('pointerleave'))
  assert.equal(frames.size, 0, 'leaving the card does not resume flow behind its menu')
  row.removeAttribute('data-prts-row-menu-open')
  animator.refreshMotion()
  assert.equal(frames.size, 1, 'closing the menu resumes the existing flow')
  assert.deepEqual(filaments.map(filament => filament.getAttribute('d')), menuPaths, 'resuming does not reset the visible contour')

  row.dispatchEvent(new dom.window.Event('pointerenter'))
  runFrame(90)
  assert.equal(frames.size, 1, 'a pointer boundary alone does not grant hover')
  row.setAttribute('data-prts-row-hover', '')
  animator.refreshMotion(row)
  runFrame(100)
  runFrame(200)
  runFrame(320)
  assert.equal(frames.size, 0, 'hover settles to a straight, stationary filament')
  const hoveredPaths = filaments.map(filament => filament.getAttribute('d'))
  for (const path of hoveredPaths) {
    assert.match(path, /M 20 31 C .* 68 31$/)
    const yCoordinates = path.match(/-?\d+(?:\.\d+)?/g).map(Number).filter((_value, index) => index % 2 === 1)
    assert.ok(yCoordinates.every(value => value === 31))
  }

  row.removeAttribute('data-prts-row-hover')
  animator.refreshMotion(row)
  assert.equal(frames.size, 1)
  runFrame(370)
  runFrame(470)
  assert.notDeepEqual(filaments.map(filament => filament.getAttribute('d')), hoveredPaths)

  document.documentElement.dataset.prtsMotion = 'reduced'
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  assert.equal(frames.size, 0)
  const reducedPaths = filaments.map(filament => filament.getAttribute('d'))
  assert.deepEqual(reducedPaths, initialPaths, 'reduced motion restores the static tensioned contour')
  await new Promise(resolve => dom.window.setTimeout(resolve, 24))
  assert.deepEqual(filaments.map(filament => filament.getAttribute('d')), reducedPaths)

  animator.dispose()
  assert.equal(frames.size, 0)
  assert.equal(mediaListeners.size, 0)
})

test('keeps every optical layer of a filament on the same flowing path', () => {
  const dom = new JSDOM(`<!doctype html><svg><g id="lifeline">
    <g data-prts-session-lifeline-filament="core">
      <path data-prts-session-lifeline-layer="halo"></path>
      <path data-prts-session-lifeline-layer="body"></path>
      <path data-prts-session-lifeline-layer="core"></path>
    </g>
  </g></svg>`)
  const lifeline = dom.window.document.querySelector('#lifeline')
  assert.equal(configureSessionLifeline(lifeline, { start: 8, end: 88, baseline: 16, lift: 4 }), true)
  const paths = Array.from(lifeline.querySelectorAll('[data-prts-session-lifeline-layer]'), layer => layer.getAttribute('d'))
  assert.equal(paths.length, 3)
  assert.equal(new Set(paths).size, 1)
  assert.match(paths[0], /^M 8 16 C /)
})

test('idle flow preserves its selected speed, shares one deadline and releases all work', t => {
  const dom = new JSDOM('<div aria-selected="true"><svg><g><path data-prts-session-lifeline-filament=""></path></g></svg></div>',
    { pretendToBeVisual: true })
  t.after(() => dom.window.close())
  const { document } = dom.window
  document.documentElement.dataset.prtsSessionFlowSpeed = '1.5'
  const row = document.querySelector('div')
  const line = document.querySelector('g')
  const path = document.querySelector('path')
  const geometry = { start: 12, end: 220, baseline: 24, lift: 14 }
  configureSessionLifeline(line, geometry)
  const timers = new Map(), frames = new Map()
  let time = 0, id = 0
  const window = {
    performance: { now: () => time },
    setTimeout(fn, delay) { timers.set(++id, { fn, due: time + delay }); return id },
    clearTimeout(key) { timers.delete(key) },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id },
    cancelAnimationFrame(key) { frames.delete(key) },
  }
  const runTimer = () => {
    assert.equal(timers.size, 1)
    const [[key, { fn, due }]] = timers
    timers.delete(key)
    time = due
    fn()
  }
  const runFrame = () => {
    assert.equal(frames.size, 1)
    const [[key, fn]] = frames
    frames.delete(key)
    fn(time)
  }
  const animator = createSessionLifelineAnimator({ document, window })
  animator.start()
  animator.setTarget(row, line)
  const first = [...timers.keys()]
  time = 5000
  for (let i = 0; i < 50; i++) document.dispatchEvent(new dom.window.Event('wheel'))
  assert.deepEqual([...timers.keys()], first)
  runTimer()
  assert.equal(time, 15000)
  runTimer()
  assert.equal(time, 20000)
  runFrame()
  assert.equal(frames.size, 0)
  for (let i = 0; i < 12; i++) {
    animator.setTarget(row, line)
    runTimer()
  }
  assert.ok(Math.abs(time - 21000) < .001)
  assert.equal(path.getAttribute('d'), createSessionLifelinePath(geometry, 2.4 + 1.5))
  document.dispatchEvent(new dom.window.Event('pointerdown'))
  runFrame()
  assert.equal(frames.size, 1)
  assert.equal(timers.size, 1)

  // Fixed modes have no inactivity timer. Only eco needs a frame timer.
  const mode = value => {
    document.documentElement.dataset.prtsSessionPlayback = value
    animator.refreshMotion()
  }
  mode('eco')
  assert.equal(frames.size, 0)
  const start = time
  for (let i = 0; i < 12; i++) {
    document.dispatchEvent(new dom.window.Event('pointerdown'))
    runTimer()
  }
  assert.ok(Math.abs(time - start - 1000) < .001)
  assert.equal(frames.size, 0)
  mode('full')
  assert.equal(timers.size, 0)
  runFrame()
  assert.equal(frames.size, 1)
  mode('auto')
  assert.equal(timers.size, 1)
  animator.dispose()
  document.dispatchEvent(new dom.window.Event('keydown'))
  assert.equal(timers.size + frames.size, 0)
})
