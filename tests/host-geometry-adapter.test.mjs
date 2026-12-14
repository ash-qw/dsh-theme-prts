import assert from 'node:assert/strict'
import test from 'node:test'
import { createHostGeometryAdapter } from '../src/client/host-geometry-adapter.js'
import { createDom, manualFrames } from './helpers/dom.mjs'

const topInset = '--prts-host-top-inset'
const sidebarWidth = '--prts-sidebar-width'

function setup(t, { animation = true } = {}) {
  const { window } = createDom(`<main><aside data-prts-region="sessions"></aside></main><nav data-prts-nav-rail></nav>`,
    { pretendToBeVisual: animation })
  const { document } = window
  const timing = animation ? manualFrames(window) : {}
  const frame = document.querySelector('main'), sidebar = document.querySelector('aside'), rail = document.querySelector('nav')
  const metrics = { top: 56, width: 280 }
  frame.getBoundingClientRect = () => ({ top: metrics.top })
  sidebar.getBoundingClientRect = () => ({ width: metrics.width })
  const adapter = createHostGeometryAdapter({ document, window })
  t.after(() => { adapter.dispose(); window.close() })
  return { ...timing, window, document, frame, sidebar, rail, metrics, adapter, root: document.documentElement }
}

test('sidebar and frame resize update before paint and restore preexisting inline values', t => {
  const { root, frame, sidebar, rail, window, metrics, adapter, frames } = setup(t)
  let resize, disconnected = 0
  const observed = []
  window.ResizeObserver = class {
    constructor(callback) { resize = callback }
    observe(target) { observed.push(target) }
    disconnect() { disconnected++ }
  }
  // jsdom discards priorities on custom properties. Chromium covers !important restoration.
  root.style.setProperty(topInset, '12px')
  rail.style.setProperty(sidebarWidth, '9px')
  assert.equal(adapter.start(frame), true)
  assert.equal(adapter.start(frame), true)
  assert.equal(frames.size, 1)
  assert.deepEqual(observed, [frame, sidebar])
  assert.equal(root.style.getPropertyValue(topInset), '56px')
  assert.equal(root.style.getPropertyValue(sidebarWidth), '')
  assert.equal(sidebar.style.getPropertyValue(sidebarWidth), '280px')
  assert.equal(rail.style.getPropertyValue(sidebarWidth), '280px')
  metrics.top = 72.527
  resize([{ target: frame, contentRect: { height: 600 } }])
  assert.equal(root.style.getPropertyValue(topInset), '72.53px')
  assert.equal(frames.size, 0)
  metrics.top = 80
  resize([{ target: frame, contentRect: { height: 600 } }, { target: rail }])
  assert.equal(root.style.getPropertyValue(topInset), '72.53px')
  metrics.width = 340
  resize([{ target: sidebar }])
  assert.equal(rail.style.getPropertyValue(sidebarWidth), '340px')
  assert.equal(sidebar.style.getPropertyValue(sidebarWidth), '340px')
  assert.equal(root.style.getPropertyValue(topInset), '80px')
  adapter.dispose()
  assert.equal(disconnected, 1)
  assert.equal(sidebar.style.getPropertyValue(sidebarWidth), '')
  assert.equal(rail.style.getPropertyValue(sidebarWidth), '9px')
  assert.equal(root.style.getPropertyValue(topInset), '12px')
})

test('window resize bursts queue one settled frame and release timers on remount and disposal', t => {
  const { root, frame, sidebar, document, window, metrics, adapter, advance, frames } = setup(t)
  const timers = new Map()
  let id = 0
  window.setTimeout = callback => { timers.set(++id, callback); return id }
  window.clearTimeout = handle => timers.delete(handle)
  const resize = () => window.dispatchEvent(new window.Event('resize'))
  adapter.start(frame)
  advance()
  metrics.top = 84
  resize(); resize(); resize()
  assert.equal(timers.size, 1)
  assert.equal(frames.size, 0)
  const [settled] = timers.values()
  timers.clear()
  settled()
  assert.equal(frames.size, 1)
  assert.equal(root.style.getPropertyValue(topInset), '56px')
  advance()
  assert.equal(root.style.getPropertyValue(topInset), '84px')
  resize()
  const next = document.createElement('main')
  next.getBoundingClientRect = () => ({ top: -1 })
  frame.replaceWith(next)
  assert.equal(adapter.refresh(), 0)
  adapter.start(next)
  assert.equal(timers.size, 0)
  assert.equal(sidebar.style.getPropertyValue(sidebarWidth), '')
  assert.equal(root.style.getPropertyValue(topInset), '0px')
  resize()
  adapter.dispose()
  resize()
  assert.equal(timers.size, 0)
  assert.equal(frames.size, 0)
  assert.equal(root.style.getPropertyValue(topInset), '')
})

test('without animation or resize observers, invalid and out-of-window insets stay bounded', t => {
  const { window, root, frame, rail, metrics, adapter } = setup(t, { animation: false })
  rail.remove()
  assert.equal(adapter.start(null), false)
  metrics.top = Number.NaN
  adapter.start(frame)
  assert.equal(root.style.getPropertyValue(topInset), '0px')
  metrics.top = window.innerHeight + 100
  assert.equal(adapter.refresh(), window.innerHeight)
  metrics.top = -.001
  adapter.start(frame)
  assert.equal(root.style.getPropertyValue(topInset), '0px')
})
