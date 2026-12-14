import assert from 'node:assert/strict'
import test from 'node:test'
import { createDom, manualFrames } from './helpers/dom.mjs'
import { createLayoutStabilityDiagnostics } from '../src/client/layout-stability-diagnostics.js'

function setup(t, search = '') {
  const { window } = createDom(`<main data-prts-region="operation">
    <div data-conversation-scroll><div data-message-role="user">question</div><button>action</button></div>
  </main>`, { url: 'http://localhost/' + search })
  const { document } = window
  const diagnostics = createLayoutStabilityDiagnostics({ document, window })
  t.after(() => { diagnostics.dispose(); window.close() })
  return { window, document, diagnostics, ...manualFrames(window), scroller: document.querySelector('[data-conversation-scroll]') }
}

test('diagnostics stay inert without opt-in, even if location is unavailable', t => {
  const { window, document, frames, diagnostics } = setup(t)
  assert.equal(diagnostics.start(), false)
  const unavailable = { get location() { throw Error('window closed') } }
  assert.equal(createLayoutStabilityDiagnostics({ document, window: unavailable }).start(), false)
  assert.equal(window.__PRTS_LAYOUT_DIAGNOSTICS__, undefined)
  assert.equal(frames.size, 0)
})

test('geometry samples distinguish anchor motion from scrolling and clear the baseline on remount', async t => {
  const { document, window, diagnostics, scroller, advance, frames } = setup(t)
  document.documentElement.dataset.prtsDiagnostics = 'layout'
  const button = document.querySelector('button')
  let top = 100, height = 1000
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: 500 })
  scroller.firstElementChild.getBoundingClientRect = () => ({ top, bottom: top + 40 })
  Object.defineProperty(scroller, 'scrollHeight', { get: () => height })
  assert.equal(diagnostics.start(), true)
  assert.equal(diagnostics.start(), false)
  const records = window.__PRTS_LAYOUT_DIAGNOSTICS__
  advance(); advance()
  assert.equal(records.length, 0)
  top += 15
  advance()
  scroller.scrollTop = 40
  height += 200
  top = -120
  advance()
  assert.deepEqual(records.map(({ scrollDelta, heightDelta, anchorDelta, anchor }) => [scrollDelta, heightDelta, anchorDelta, anchor]),
    [[0, 0, 15, 'div[user]'], [40, 200, undefined, undefined]])
  scroller.remove()
  advance()
  document.querySelector('main').append(scroller)
  scroller.scrollTop = 90
  advance()
  assert.equal(records.length, 2)
  button.setAttribute('data-prts-conversation-control', 'micro')
  await Promise.resolve()
  assert.equal(records.at(-1).attribute, 'data-prts-conversation-control')
  assert.equal(records.at(-1).node, 'button[micro]')
  assert.equal(records.at(-1).type, 'adapter-style')
  diagnostics.dispose()
  assert.equal(window.__PRTS_LAYOUT_DIAGNOSTICS__, undefined)
  assert.equal(frames.size, 0)
})

test('performance diagnostics retain only recent samples, filter sources, and release event handlers', t => {
  const { window, document, diagnostics } = setup(t, '?prtsDiagnostics=layout')
  let emit, disconnected = 0
  const subscriptions = []
  window.PerformanceObserver = class {
    constructor(callback) { emit = entries => callback({ getEntries: () => entries }) }
    observe(options) { subscriptions.push(options) }
    disconnect() { disconnected++ }
  }
  diagnostics.start()
  const records = window.__PRTS_LAYOUT_DIAGNOSTICS__
  assert.deepEqual(subscriptions, [{ type: 'layout-shift', buffered: true }, { type: 'longtask', buffered: true }])
  emit(Array.from({ length: 245 }, (_, duration) => ({ entryType: 'longtask', duration })))
  assert.equal(records.length, 240)
  assert.equal(records[0].duration, 5)
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'PageDown' }))
  assert.equal(records.at(-1).event, 'keydown')
  assert.equal(records.at(-1).key, 'PageDown')
  emit([
    { entryType: 'layout-shift', value: .07, hadRecentInput: true, sources: [{}, { node: document.querySelector('button') }] },
    { entryType: 'longtask', duration: 65.734 }, { entryType: 'unrelated' },
  ])
  assert.deepEqual(records.at(-2).sources, ['button'])
  assert.equal(records.at(-2).recentInput, true)
  assert.equal(records.at(-1).duration, 65.73)
  const replacement = []
  window.__PRTS_LAYOUT_DIAGNOSTICS__ = replacement
  diagnostics.dispose()
  document.dispatchEvent(new window.Event('wheel'))
  assert.equal(disconnected, 1)
  assert.equal(records.at(-1).type, 'long-task')
  assert.equal(window.__PRTS_LAYOUT_DIAGNOSTICS__, replacement)
})

test('a partially supported PerformanceObserver does not disable input or geometry sampling', t => {
  const { window, document, diagnostics, frames } = setup(t, '?prtsDiagnostics=layout')
  let released = false
  window.PerformanceObserver = class {
    observe({ type }) { if (type === 'longtask') throw Error('unsupported') }
    disconnect() { released = true }
  }
  assert.equal(diagnostics.start(), true)
  assert.equal(released, true)
  assert.equal(frames.size, 1)
  document.dispatchEvent(new window.Event('wheel'))
  assert.equal(window.__PRTS_LAYOUT_DIAGNOSTICS__.at(-1).event, 'wheel')
})
