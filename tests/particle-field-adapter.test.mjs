import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import test from 'node:test'

import { PARTICLE_DENSITY_PROFILES, createOrthogonalTargets, createParticleFieldAdapter, findAlphaBounds, inspectOrthogonalCoverage, pointerRadiusForFieldSize } from '../src/client/particle-field-adapter.js'
import { createExactEmblemMask } from '../scripts/png-alpha.mjs'
import { createBackgroundStore } from '../src/client/custom-background.js'

function fixture(width = 1440, reduced = false) {
  const dom = new JSDOM(`<!doctype html><html><body>
    <main data-prts-region="operation">
      <div data-slot="conversation">
        <div data-conversation-scroll>
          <article data-chat-flow-kind="assistant-step"><div data-prts-ai-surface>回复</div></article>
        </div>
      </div>
    </main>
  </body></html>`, { pretendToBeVisual: true })
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 800 })
  dom.window.matchMedia = () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} })

  const scroller = dom.window.document.querySelector('[data-conversation-scroll]')
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 800 })

  let now = 0
  const frames = new Map()
  let nextFrameId = 1
  Object.defineProperty(dom.window.performance, 'now', { configurable: true, value: () => now })
  dom.window.requestAnimationFrame = callback => { const id = nextFrameId++; frames.set(id, callback); return id }
  dom.window.cancelAnimationFrame = id => frames.delete(id)

  return {
    dom,
    scroller,
    step(ms = 16) {
      now += ms
      const callbacks = [...frames.values()]
      frames.clear()
      for (const callback of callbacks) callback(now)
    },
    pendingFrames() {
      return frames.size
    },
  }
}

function masksFor(emblems = [{ key: 'rhodes-island' }]) {
  const width = 96
  const height = 96
  const alpha = new Uint8Array(width * height)
  for (let y = 8; y < 88; y += 1) {
    for (let x = 8; x < 88; x += 1) alpha[y * width + x] = 255
  }
  const encoded = Buffer.from(alpha).toString('base64')
  return emblems.map(entry => ({ key: entry.key, width, height, alpha: encoded, opticalScale: 0.86 }))
}

test('scales pointer repulsion with the current emblem size inside a local interaction range', () => {
  assert.equal(pointerRadiusForFieldSize(230), 56)
  assert.equal(pointerRadiusForFieldSize(280), 56)
  assert.equal(pointerRadiusForFieldSize(320), 64)
  assert.equal(pointerRadiusForFieldSize(480), 96)
  assert.equal(pointerRadiusForFieldSize(580), 96)
})

test('particle field follows operation size changes and releases its resize subscription', () => {
  const { dom, step } = fixture()
  const { window } = dom, { document } = window
  const operation = document.querySelector('[data-prts-region="operation"]')
  const watched = new Set()
  let resized
  window.ResizeObserver = class {
    constructor(callback) { resized = callback }
    observe(node) { watched.add(node) }
    disconnect() { watched.clear() }
  }
  const adapter = createParticleFieldAdapter({ window, document, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })
  assert.ok(watched.has(operation))
  window.dispatchEvent(new window.Event('resize'))
  step()
  assert.equal(adapter.inspect().resizing, false)
  resized([{ target: operation, contentRect: { width: 900, height: 800 } }])
  step()
  assert.equal(adapter.inspect().resizing, true)
  adapter.dispose()
  assert.equal(watched.size, 0)
  window.close()
})

test('mounts one ambient field and particle canvas, then removes every owned layer', () => {
  const { dom } = fixture()
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></svg>',
    emblemMasks: masksFor(),
  })

  adapter.update({ enabled: true, texture: 'full', motion: 'full' })

  const ambient = dom.window.document.querySelector('[data-prts-ambient-layer]')
  const canvas = dom.window.document.querySelector('[data-prts-particle-layer]')
  assert.ok(ambient)
  assert.equal(ambient.childElementCount, 0, 'the static background needs no animated placeholders')
  assert.equal(canvas?.tagName, 'CANVAS')
  assert.equal(canvas.hasAttribute('data-prts-particle-ready'), true)
  assert.equal(adapter.inspect().firstFrameReady, true)
  assert.equal(adapter.inspect().mounted, true)

  adapter.dispose()
  assert.equal(dom.window.document.querySelector('[data-prts-ambient-layer]'), null)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]'), null)
})

test('defers particle construction and rendering while the startup sequence is active', () => {
  const { dom, pendingFrames } = fixture()
  let arcs = 0
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() {},
    beginPath() {},
    arc() { arcs += 1 },
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })

  adapter.setStartupActive(true)
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
  })

  const paused = adapter.inspect()
  assert.equal(paused.startupPaused, true)
  assert.equal(paused.suspended, true)
  assert.equal(paused.particles, 0)
  assert.equal(paused.targetParticles, 0)
  assert.equal(paused.firstFrameReady, true)
  assert.equal(pendingFrames(), 0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').style.visibility, '')

  adapter.setStartupActive(false)
  const resumed = adapter.inspect()
  assert.equal(resumed.startupPaused, false)
  assert.equal(resumed.suspended, false)
  assert.ok(resumed.particles > 0)
  assert.ok(arcs > 0)
  assert.ok(pendingFrames() > 0)
  adapter.dispose()
})

test('keeps the communication backdrop mounted when ambient texture is disabled', () => {
  const { dom } = fixture()
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })

  adapter.update({ enabled: true, texture: 'off', conversationStyle: 'native', motion: 'reduced' })
  const ambient = dom.window.document.querySelector('[data-prts-ambient-layer]')
  assert.equal(ambient.hidden, true)

  adapter.update({ enabled: true, texture: 'off', conversationStyle: 'deck-chat', motion: 'reduced' })
  assert.equal(ambient.hidden, false)
  adapter.dispose()
})

test('sleeps after the particle field visually settles and wakes for interaction', () => {
  const { dom, step, pendingFrames } = fixture()
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
  })

  for (let index = 0; index < 20; index += 1) step(16)
  assert.equal(adapter.inspect().sleeping, true)
  assert.equal(pendingFrames(), 0)

  operation.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 1350, clientY: 18 }))
  operation.dispatchEvent(new dom.window.MouseEvent('pointerleave'))
  assert.equal(pendingFrames(), 0, 'crossing empty space on the way to the sidebar leaves the canvas asleep')

  operation.dispatchEvent(new dom.window.MouseEvent('pointermove', {
    clientX: 420,
    clientY: 320,
    bubbles: true,
  }))
  assert.equal(adapter.inspect().sleeping, false)
  assert.equal(pendingFrames(), 1)
  step(16)
  assert.equal(adapter.inspect().pointer.active, true)

  operation.dispatchEvent(new dom.window.MouseEvent('pointerleave', { bubbles: true }))
  assert.equal(pendingFrames(), 1)
  adapter.dispose()
})

test('settling frames reuse the conversation anchor until the next scroll', () => {
  const { dom, scroller, step, pendingFrames } = fixture()
  const { window } = dom
  let reads = 0, offset = 0, paints = 0, firstY
  Object.defineProperty(scroller, 'scrollTop', { get() { reads++; return offset } })
  window.CanvasRenderingContext2D = class {}
  window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, clearRect() { paints++; firstY = undefined }, beginPath() {},
    arc(x, y) { firstY ??= y }, fill() {},
  })
  const adapter = createParticleFieldAdapter({ document: window.document, window, emblem: '<svg />', emblemMasks: masksFor() })
  try {
    adapter.update({ enabled: true, motion: 'full' })
    for (let i = 0; i < 12; i++) step()
    const startY = firstY
    offset = 300
    scroller.dispatchEvent(new window.Event('scroll'))
    step()
    const firstReads = reads
    const firstPaint = paints
    for (let i = 0; i < 12; i++) step()
    assert.ok(paints > firstPaint)
    assert.equal(reads, firstReads)
    assert.ok(firstY < startY)
    offset = 0
    scroller.dispatchEvent(new window.Event('scroll'))
    for (let i = 0; i < 100; i++) step()
    assert.ok(reads > firstReads)
    assert.ok(Math.abs(firstY - startY) < 0.5)
    assert.equal(pendingFrames(), 0)
  } finally {
    adapter.dispose()
    window.close()
  }
})

test('pauses particle frames for a scheme transition and resumes them afterward', () => {
  const { dom, pendingFrames } = fixture()
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
  })

  assert.ok(pendingFrames() > 0)
  adapter.setSchemeTransitionActive(true)
  assert.equal(adapter.inspect().schemeTransitionPaused, true)
  assert.equal(adapter.inspect().suspended, true)
  assert.equal(pendingFrames(), 0)

  adapter.setSchemeTransitionActive(false)
  assert.equal(adapter.inspect().schemeTransitionPaused, false)
  assert.equal(adapter.inspect().suspended, false)
  assert.ok(pendingFrames() > 0)
  adapter.dispose()
})

test('keeps the hero exit drawing through initial and streamed content updates, then restores hydration protection', async () => {
  const { dom, scroller, step } = fixture()
  let paints = 0
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, clearRect() { paints += 1 }, beginPath() {}, arc() {}, fill() {},
    set fillStyle(value) {},
  })
  scroller.innerHTML = '<span data-slot="conversation.hero.brand.mark"></span>'
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({ enabled: true, motion: 'full', heroParticleDensity: 'standard', conversationParticleDensity: 'light' })
  const addContent = () => {
    for (let i = 0; i < 6; i++) scroller.appendChild(dom.window.document.createTextNode('response chunk'))
  }
  try {
    assert.ok(adapter.inspect().particles > 0)
    scroller.replaceChildren()
    addContent()
    await Promise.resolve()
    assert.equal(adapter.inspect().hero, false)
    assert.ok(adapter.inspect().transition)
    assert.equal(adapter.inspect().hydrationPaused, false, 'the first send must release an initial mutation pause')
    for (let i = 0; i < 60; i++) {
      addContent()
      await Promise.resolve()
      const before = paints
      step(16)
      assert.ok(paints > before, 'content updates must not cancel the active hero exit frame')
      if (!adapter.inspect().transition) break
    }
    assert.equal(adapter.inspect().transition, null, 'the exit must finish within its normal animation duration')
    addContent()
    await Promise.resolve()
    assert.equal(adapter.inspect().hydrationPaused, true, 'ordinary body content retains hydration protection')
  } finally {
    adapter.dispose(); dom.window.close()
  }
})

test('runs only one particle frame per browser frame after mounting a hero', async () => {
  const { dom, scroller, step, pendingFrames } = fixture()
  let paints = 0
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, clearRect() { paints++ }, beginPath() {}, arc() {}, fill() {},
    set fillStyle(value) {},
  })
  scroller.innerHTML = '<span data-slot="conversation.hero.brand.mark"></span>'
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  try {
    adapter.update({ enabled: true, motion: 'full' })
    assert.equal(pendingFrames(), 1)
    scroller.replaceChildren()
    await Promise.resolve()
    for (let i = 0; i < 30; i++) {
      const before = paints
      step()
      assert.equal(paints - before, 1)
      assert.equal(pendingFrames(), 1)
    }
    adapter.dispose()
    const before = paints
    step()
    assert.equal(paints, before)
    assert.equal(pendingFrames(), 0)
  } finally { adapter.dispose(); dom.window.close() }
})

test('hero exit preserves scattered positions and continues through container resizes', async () => {
  for (const initialResize of [false, true]) {
    const { dom, scroller, step } = fixture()
    const operation = dom.window.document.querySelector('main')
    operation.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 800 })
    let resize, paints = 0, points = []
    dom.window.ResizeObserver = class { constructor(callback) { resize = callback } observe() {} disconnect() {} }
    dom.window.CanvasRenderingContext2D = class {}
    dom.window.HTMLCanvasElement.prototype.getContext = () => ({
      setTransform() {}, clearRect() { paints++; points = [] }, beginPath() {},
      arc(x, y) { points.push([x, y]) }, fill() {}, set fillStyle(value) {},
    })
    scroller.innerHTML = '<span data-slot="conversation.hero.brand.mark"></span>'
    const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
    try {
      adapter.update({ enabled: true, motion: 'full' })
      if (initialResize) resize([{ target: operation, contentRect: { width: 1400, height: 800 } }])
      scroller.replaceChildren()
      await Promise.resolve()
      assert.equal(adapter.inspect().resizing, false)
      for (let i = 0; i < 12; i++) step()
      for (const width of [1350, 1280, 1200]) {
        const beforePositions = points
        resize([{ target: operation, contentRect: { width, height: 760 } }])
        assert.equal(adapter.inspect().suspended, false)
        assert.equal(adapter.inspect().resizing, false)
        adapter.repaintScheme()
        assert.deepEqual(points, beforePositions, 'resizing must not snap scattered particles back to a mark')
        assert.equal(adapter.inspect().canvasWidth, width)
        const beforePaints = paints
        step()
        assert.equal(paints - beforePaints, 1)
      }
      for (let i = 0; i < 45; i++) step()
      assert.equal(adapter.inspect().transition, null)
      resize([{ target: operation, contentRect: { width: 1100, height: 760 } }])
      assert.equal(adapter.inspect().resizing, true, 'normal body resizing still uses the existing freeze transaction')
    } finally { adapter.dispose(); dom.window.close() }
  }
})

test('pauses particle rendering during bulk hydration and resumes after stable frames', async () => {
  const { dom, scroller, step } = fixture()
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })

  const fragment = dom.window.document.createDocumentFragment()
  for (let index = 0; index < 20; index += 1) {
    const turn = dom.window.document.createElement('article')
    turn.setAttribute('data-chat-flow-kind', 'assistant-step')
    turn.textContent = 'hydrated turn'
    fragment.appendChild(turn)
  }
  scroller.appendChild(fragment)
  await Promise.resolve()
  assert.equal(adapter.inspect().hydrationPaused, true)

  await new Promise(resolve => dom.window.setTimeout(resolve, 130))
  step()
  step()
  assert.equal(adapter.inspect().hydrationPaused, false)
  adapter.dispose()
})

test('chat flow batches count toward hydration without searching each row for the scroller or home emblem', async t => {
  const { dom, scroller } = fixture()
  const { window } = dom
  const { document } = window
  const flow = document.createElement('div')
  flow.dataset.slot = 'conversation.chat.flow'
  scroller.append(flow)
  const adapter = createParticleFieldAdapter({ document, window, emblem: '<svg />', emblemMasks: masksFor() })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.update({ enabled: true, motion: 'full' })
  const rows = Array.from({ length: 20 }, () => {
    const row = document.createElement('article')
    row.dataset.chatFlowKind = 'assistant-step'
    row.innerHTML = '<div><p>回复</p></div>'
    return row
  })
  const queries = rows.map(row => t.mock.method(row, 'querySelector'))
  flow.append(...rows)
  await Promise.resolve()
  assert.equal(adapter.inspect().hydrationPaused, true)
  assert.ok(queries.every(query => query.mock.callCount() === 0))
  const hero = document.createElement('section')
  hero.innerHTML = '<span data-slot="conversation.hero.brand.mark"></span>'
  flow.replaceChildren()
  scroller.append(hero)
  await Promise.resolve()
  assert.equal(adapter.inspect().hero, true)
})

test('hydration counting stops as soon as the accumulated burst reaches the pause threshold', async t => {
  const { dom, scroller } = fixture()
  const { window } = dom
  const { document } = window
  const adapter = createParticleFieldAdapter({ document, window, emblem: '<svg />', emblemMasks: masksFor() })
  t.after(() => { adapter.dispose(); window.close() })
  adapter.update({ enabled: true, motion: 'full' })
  const history = document.createElement('section')
  history.innerHTML = '<article data-chat-flow-kind="assistant-step"></article>'.repeat(8)
  scroller.append(history)
  await Promise.resolve()
  assert.equal(adapter.inspect().hydrationPaused, false)

  const batch = history.cloneNode(true)
  let counted = 0
  for (const row of batch.children) {
    const matches = row.matches.bind(row)
    row.matches = selector => {
      if (selector.includes('[data-chat-flow-kind]')) counted++
      return matches(selector)
    }
  }
  scroller.append(batch)
  await Promise.resolve()
  assert.equal(adapter.inspect().hydrationPaused, true)
  assert.equal(counted, 2, 'two mutation records and ten rows already meet the threshold')
})

test('canvas batches preserve per-particle colors and alpha during emblem transitions', t => {
  const { dom, scroller, step } = fixture()
  const { window } = dom
  const { document } = window
  let fills = [], points
  window.CanvasRenderingContext2D = class {}
  window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, clearRect() { fills = [] },
    beginPath() { points = 0 }, moveTo() {}, arc() { points++ },
    fill() { fills.push([this.fillStyle, points]) },
  })
  const adapter = createParticleFieldAdapter({ document, window, emblem: '<svg />', emblemMasks: masksFor() })
  t.after(() => { adapter.dispose(); window.close() })
  const emblem = n => ({ kind: 'custom', key: String(n), targets: {
    standard: Array.from({ length: n }, (_, i) => ({ x: i / 10, y: 0 })),
  } })
  adapter.setCustomEmblemConfiguration({ conversation: [emblem(2), emblem(5)] })
  adapter.update({ enabled: true, motion: 'full', conversationParticleDensity: 'standard' })
  assert.deepEqual(fills, [['rgba(238,246,242,0.72)', 2]])
  scroller.scrollTop = 800
  scroller.dispatchEvent(new window.Event('scroll'))
  step()
  assert.deepEqual(fills, [['rgba(238,246,242,0.72)', 2], ['rgba(238,246,242,0)', 3]])
  step(450)
  assert.equal(fills.length, 2)
  assert.deepEqual(fills[0], ['rgba(46,215,228,0.72)', 2])
  assert.match(fills[1][0], /^rgba\(46,215,228,0\.\d+\)$/)
  assert.notEqual(fills[0][0], fills[1][0])
  assert.equal(fills[1][1], 3)
  document.documentElement.dataset.prtsScheme = 'light'
  step(450)
  assert.deepEqual(fills, [['rgba(41,49,46,0.66)', 5]])
})

test('performs zero layout and computed-style reads inside a particle animation frame', () => {
  const { dom, step } = fixture()
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let rectReads = 0
  let styleReads = 0
  const originalRect = dom.window.Element.prototype.getBoundingClientRect
  const originalComputedStyle = dom.window.getComputedStyle.bind(dom.window)
  dom.window.Element.prototype.getBoundingClientRect = function () {
    rectReads += 1
    if (this === operation) return { left: 0, top: 0, width: 1440, height: 800 }
    return originalRect.call(this)
  }
  dom.window.getComputedStyle = (...args) => {
    styleReads += 1
    return originalComputedStyle(...args)
  }
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'ultra',
    heroParticleDensity: 'ultra',
  })
  operation.dispatchEvent(new dom.window.MouseEvent('pointermove', {
    clientX: 420,
    clientY: 320,
    bubbles: true,
  }))
  rectReads = 0
  styleReads = 0
  step(16)
  assert.equal(rectReads, 0)
  assert.equal(styleReads, 0)
  adapter.dispose()
})
test('clears stationary pointer force while a resized canvas is waiting for its final commit', async () => {
  const { dom, step } = fixture()
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let left = 100
  let operationWidth = 1000
  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }
  operation.getBoundingClientRect = () => ({
    left,
    top: 20,
    right: left + operationWidth,
    bottom: 820,
    width: operationWidth,
    height: 800,
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })
  const canvas = dom.window.document.querySelector('[data-prts-particle-layer]')
  canvas.getBoundingClientRect = () => ({
    left,
    top: 20,
    right: left + operationWidth,
    bottom: 820,
    width: operationWidth,
    height: 800,
  })

  operation.dispatchEvent(new dom.window.MouseEvent('pointermove', {
    clientX: 600,
    clientY: 420,
    bubbles: true,
  }))
  assert.deepEqual(adapter.inspect().pointer, {
    active: true,
    clientX: 600,
    clientY: 420,
    x: 500,
    y: 400,
  })

  left = 220
  operationWidth = 900
  resizeCallback([{ target: operation, contentRect: { width: 900, height: 800 } }])
  step()
  assert.equal(adapter.inspect().resizing, true)
  assert.equal(adapter.inspect().pointer.active, false)
  assert.equal(adapter.inspect().pointer.clientX, 600)
  await new Promise(resolve => dom.window.setTimeout(resolve, 170))
  step()
  step()
  assert.equal(adapter.inspect().resizing, false)
  assert.equal(adapter.inspect().fieldWidth, 900)
  assert.equal(adapter.inspect().resizeCommits, 1)
  adapter.dispose()
})

test('enforces standard density as the minimum for the complete hero mark', () => {
  const { dom, scroller } = fixture()
  scroller.innerHTML = '<section data-phase="hero"><span data-slot="conversation.hero.brand.mark"></span><div data-composer-seat></div></section>'
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'light',
    heroParticleDensity: 'light',
  })
  assert.equal(adapter.inspect().hero, true)
  assert.equal(adapter.inspect().density, 'standard')
  assert.ok(adapter.inspect().particles > 289)
  adapter.dispose()
})

test('alternates sides at viewport boundaries and keeps upward reassembly at the new top endpoint', () => {
  const { dom, scroller, step } = fixture()
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })

  scroller.scrollTop = 824
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.deepEqual(adapter.inspect().transition, { fromSide: -1, toSide: 1, direction: 1 })
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().side, 1)

  scroller.scrollTop = 776
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.deepEqual(adapter.inspect().transition, { fromSide: 1, toSide: -1, direction: -1 })
  for (let index = 0; index < 55; index += 1) step(16)
  assert.ok(adapter.inspect().anchor.verticalProgress > 0.95)
  for (let index = 0; index < 15; index += 1) step(16)
  const state = adapter.inspect()
  assert.equal(state.side, -1)
  assert.ok(state.anchor.verticalProgress > 0.95)
  adapter.dispose()
})

test('keeps traversal continuous in both directions and reanchors speed changes without a dead zone', () => {
  const { dom, scroller, step } = fixture()
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({ enabled: true, texture: 'full', motion: 'full', particleTraversalSpeed: 0.5 })

  scroller.scrollTop = 1500
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().transition, null)
  assert.ok(adapter.inspect().traversalProgress > 0.9)

  scroller.scrollTop = 1600
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.deepEqual(adapter.inspect().transition, { fromSide: -1, toSide: 1, direction: 1 })
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().segment, 1)

  scroller.scrollTop = 1900
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().transition, null)
  assert.equal(adapter.inspect().traversalProgress, 0.1875)
  scroller.scrollTop = 1700
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().traversalProgress, 0.0625, 'reverse scrolling must move immediately')
  scroller.scrollTop = 1900
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().traversalProgress, 0.1875, 'returning must restore the same position')

  const coordinateBeforeSpeedChange = adapter.inspect().traversalCoordinate
  adapter.update({ enabled: true, texture: 'full', motion: 'full', particleTraversalSpeed: 2 })
  assert.equal(adapter.inspect().traversalCoordinate, coordinateBeforeSpeedChange)
  assert.equal(adapter.inspect().traversalProgress, 0.1875)
  scroller.scrollTop = 2224
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().transition, null)
  scroller.scrollTop = 2225
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.deepEqual(adapter.inspect().transition, { fromSide: 1, toSide: -1, direction: 1 })

  for (let index = 0; index < 70; index += 1) step(16)
  adapter.update({ enabled: true, texture: 'full', motion: 'full', particleTraversalSpeed: 0 })
  const frozen = adapter.inspect()
  scroller.scrollTop = 10000
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().segment, frozen.segment)
  assert.equal(adapter.inspect().transition, null)
  assert.equal(adapter.inspect().traversalCoordinate, frozen.traversalCoordinate)
  assert.equal(adapter.inspect().traversalProgress, frozen.traversalProgress)
  adapter.dispose()
})

test('retargets rapid multi-cycle scrolling to the final segment without queuing another fracture', () => {
  const { dom, scroller, step } = fixture()
  const emblems = [
    { key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' },
    { key: 'lungmen', label: '龙门', source: 'data:image/png;base64,AA==' },
    { key: 'penguin-logistics', label: '企鹅物流', source: 'data:image/png;base64,AA==' },
  ]
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblems, emblemMasks: masksFor(emblems) })
  adapter.update({ enabled: true, texture: 'full', motion: 'full', particleTraversalSpeed: 2 })

  scroller.scrollTop = 400
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().nextEmblemKey, 'lungmen')
  scroller.scrollTop = 800
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().nextEmblemKey, 'penguin-logistics')

  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().segment, 2)
  assert.equal(adapter.inspect().emblemKey, 'penguin-logistics')
  assert.equal(adapter.inspect().transition, null)
  adapter.dispose()
})

test('restores a deterministic long-conversation coordinate without playing a transition', () => {
  const { dom, scroller } = fixture()
  scroller.scrollTop = 2400
  const emblems = [
    { key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' },
    { key: 'lungmen', label: '龙门', source: 'data:image/png;base64,AA==' },
  ]
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblems, emblemMasks: masksFor(emblems) })
  adapter.update({ enabled: true, texture: 'full', motion: 'full', particleTraversalSpeed: 0.5 })
  const state = adapter.inspect()
  assert.equal(state.segment, 1)
  assert.equal(state.emblemKey, 'lungmen')
  assert.equal(state.transition, null)
  assert.equal(state.traversalOffset, 0)
  assert.equal(state.traversalCoordinate, 1.5)
  assert.equal(state.traversalProgress, 0.5)
  adapter.dispose()
})

test('cycles official faction emblems as boundary transitions complete in either scroll direction', () => {
  const { dom, scroller, step } = fixture()
  const emblems = [
    { key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' },
    { key: 'lungmen', label: '龙门', source: 'data:image/png;base64,AA==' },
    { key: 'penguin-logistics', label: '企鹅物流', source: 'data:image/png;base64,AA==' },
  ]
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblems, emblemMasks: masksFor(emblems) })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })
  assert.equal(adapter.inspect().emblemKey, 'rhodes-island')

  scroller.scrollTop = 824
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().nextEmblemKey, 'lungmen')
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().emblemKey, 'lungmen')

  scroller.scrollTop = 1624
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().emblemKey, 'penguin-logistics')

  scroller.scrollTop = 776
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().emblemKey, 'rhodes-island')
  adapter.dispose()
})

test('uses a centered static emblem on phones and when reduced motion is requested', () => {
  const emblems = [
    { key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' },
    { key: 'lungmen', label: '龙门', source: 'data:image/png;base64,AA==' },
  ]
  for (const [width, reduced, motion] of [[390, false, 'system'], [390, true, 'on'], [1440, true, 'system']]) {
    const { dom, scroller } = fixture(width, reduced)
    const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblems, emblemMasks: masksFor(emblems) })
    adapter.update({ enabled: true, texture: 'restrained', motion, particleTraversalSpeed: 1 })
    const initial = adapter.inspect()
    scroller.scrollTop = 900
    scroller.dispatchEvent(new dom.window.Event('scroll'))
    const state = adapter.inspect()
    if (width <= 640) {
      assert.equal(state.anchor.horizontalProgress, 0.5)
      assert.equal(state.traversalSpeed, 0)
      assert.equal(state.segment, 0)
      assert.equal(state.emblemKey, 'rhodes-island')
      assert.equal(state.particles, initial.particles)
    }
    assert.equal(state.transition, null)
    adapter.dispose()
  }
})

test('desktop motion can override reduced motion and settle an active transition on return to system', () => {
  const { dom, scroller, step } = fixture(1440, true)
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblemMasks: masksFor(), emblem: '<svg />' })
  const prefs = { enabled: true, texture: 'full', motion: 'on', particleTraversalSpeed: 1 }
  adapter.update(prefs)
  scroller.scrollTop = 900
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.ok(adapter.inspect().transition)
  adapter.update({ ...prefs, motion: 'system' })
  step()
  assert.equal(adapter.inspect().transition, null)
  assert.equal(adapter.inspect().segment, 1)
  adapter.dispose()
})

test('reuses the static particle canvas when a phone conversation scroller is replaced', async () => {
  const { dom, scroller, step } = fixture(390)
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })
  const canvas = operation.querySelector('[data-prts-particle-layer]')
  const nextScroller = scroller.cloneNode(true)
  Object.defineProperty(nextScroller, 'clientHeight', { configurable: true, value: 800 })
  scroller.replaceWith(nextScroller)
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  step()
  assert.equal(operation.querySelector('[data-prts-particle-layer]'), canvas)
  assert.equal(adapter.inspect().emblemKey, 'rhodes-island')
  adapter.dispose()
})

test('commits phone particle resizes immediately without a dimming transaction', () => {
  const { dom } = fixture(390)
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })
  resizeCallback([{ target: operation, contentRect: { width: 420, height: 780 } }])
  const state = adapter.inspect()
  assert.equal(state.fieldWidth, 420)
  assert.equal(state.resizing, false)
  assert.equal(operation.querySelector('[data-prts-particle-layer]').hasAttribute('data-prts-resizing'), false)
  adapter.dispose()
})

test('pins a fresh conversation hero to a large Rhodes Island mark and resets traversal state', async () => {
  const { dom, scroller, step } = fixture()
  scroller.innerHTML = `<section data-phase="hero">
    <span data-slot="conversation.hero.brand.mark"><svg></svg></span>
    <h1>探索未至之境</h1>
    <div data-composer-seat></div>
  </section>`
  const emblems = [
    { key: 'lungmen', label: '龙门', source: 'data:image/png;base64,AA==' },
    { key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' },
  ]
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblems, emblemMasks: masksFor(emblems) })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })

  assert.equal(scroller.hasAttribute('data-prts-hero-active'), true)
  assert.equal(adapter.inspect().hero, true)
  assert.equal(adapter.inspect().emblemKey, 'rhodes-island')
  assert.equal(adapter.inspect().anchor.horizontalProgress, 0.5)

  scroller.scrollTop = 1640
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  assert.equal(adapter.inspect().segment, 0)
  assert.equal(adapter.inspect().transition, null)

  scroller.replaceChildren(Object.assign(dom.window.document.createElement('article'), { textContent: '第一条回复' }))
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  step(0)
  assert.equal(adapter.inspect().hero, false)
  assert.deepEqual(adapter.inspect().transition, { fromSide: -1, toSide: -1, direction: 1 })
  for (let index = 0; index < 70; index += 1) step(16)

  scroller.scrollTop = 2464
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().segment, 1)

  const nextHero = dom.window.document.createElement('section')
  nextHero.dataset.phase = 'hero'
  nextHero.innerHTML = '<span data-slot="conversation.hero.brand.mark"><svg></svg></span><div data-composer-seat></div>'
  scroller.replaceChildren(nextHero)
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  step(0)
  assert.equal(adapter.inspect().hero, true)
  assert.equal(adapter.inspect().segment, 0)
  assert.equal(adapter.inspect().side, -1)
  assert.equal(adapter.inspect().emblemKey, 'rhodes-island')
  assert.equal(adapter.inspect().layoutPhase, null)
  adapter.dispose()
})

test('refocusing the browser with unchanged background settings does not reassemble the hero', async () => {
  for (const density of ['sparse', 'light', 'standard', 'dense', 'ultra']) {
    const { dom, scroller, step } = fixture()
    scroller.innerHTML = '<span data-slot="conversation.hero.brand.mark"></span>'
    let reads = 0
    dom.window.fetch = async () => {
      reads += 1
      return { ok: true, json: async () => ({ revision: 0, sidebar: null, conversation: null, full: null }) }
    }
    const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
    const preferences = { enabled: true, motion: 'full', heroParticleDensity: density, conversationParticleDensity: 'light' }
    adapter.update(preferences)
    const store = createBackgroundStore({ window: dom.window, document: dom.window.document })
    const stop = store.subscribe(() => adapter.update(preferences))
    try {
      await store.refresh()
      await new Promise(resolve => dom.window.setTimeout(resolve, 210))
      for (let i = 0; i < 80; i++) step()
      const count = adapter.inspect().particles
      assert.ok(count > 0, 'the regression must exercise a populated particle field')
      const readsBeforeFocus = reads
      dom.window.dispatchEvent(new dom.window.Event('focus'))
      await store.refresh()
      await new Promise(resolve => dom.window.setTimeout(resolve, 210))
      assert.ok(reads > readsBeforeFocus, 'tab focus must exercise the background refresh subscription')
      assert.equal(adapter.inspect().pointer.active, false)
      assert.equal(adapter.inspect().hero, true)
      assert.equal(adapter.inspect().particles, count)
      assert.equal(adapter.inspect().densityTransition, null, `${density}: unchanged effective density must not scatter the emblem`)
      assert.equal(adapter.inspect().densityPending, false)
    } finally {
      stop(); store.dispose(); adapter.dispose(); dom.window.close()
    }
  }
})

test('debounces density changes and reassembles the current emblem without changing scene', async () => {
  const { dom, step } = fixture()
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  const standard = {
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
  }
  adapter.update(standard)
  assert.equal(adapter.inspect().particles, 400)

  adapter.update({ ...standard, conversationParticleDensity: 'ultra' })
  assert.equal(adapter.inspect().densityPending, true)
  assert.equal(adapter.inspect().particles, 400, 'the old emblem remains intact during the 180ms debounce')
  await new Promise(resolve => dom.window.setTimeout(resolve, 200))
  assert.deepEqual(adapter.inspect().densityTransition, { mode: 'reassemble', from: 400, to: 625 })
  for (let index = 0; index < 55; index += 1) step(16)
  assert.equal(adapter.inspect().particles, 625)
  assert.equal(adapter.inspect().densityCapped, false)
  assert.equal(adapter.inspect().segment, 0)
  assert.equal(adapter.inspect().side, -1)

  adapter.update({ ...standard, conversationParticleDensity: 'sparse' })
  await new Promise(resolve => dom.window.setTimeout(resolve, 200))
  for (let index = 0; index < 55; index += 1) step(16)
  assert.equal(adapter.inspect().particles, 225)

  adapter.update({ ...standard, conversationParticleDensity: 'sparse', heroParticleDensity: 'ultra' })
  assert.equal(adapter.inspect().densityPending, false, 'changing the inactive hero density must not disturb the conversation emblem')
  assert.equal(adapter.inspect().densityTransition, null)
  adapter.dispose()
})

test('shrinks particle radius while a denser complete lattice is assembled', async () => {
  const { dom, step } = fixture()
  let radii = []
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() { radii = [] },
    beginPath() {},
    arc(x, y, radius) { radii.push(radius) },
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  const preferences = {
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'light',
  }
  adapter.update(preferences)
  step(16)
  assert.deepEqual([...new Set(radii.map(radius => radius.toFixed(3)))], ['0.820'])

  adapter.update({ ...preferences, conversationParticleDensity: 'ultra' })
  await new Promise(resolve => dom.window.setTimeout(resolve, 200))
  step(16)
  step(390)
  const midpoint = adapter.inspect()
  assert.ok(midpoint.particles > 400 && midpoint.particles < 625)
  assert.ok(radii.every(radius => radius < 0.82 && radius > 0.65))

  for (let index = 0; index < 30; index += 1) step(16)
  assert.equal(adapter.inspect().particles, 625)
  assert.deepEqual([...new Set(radii.map(radius => radius.toFixed(3)))], ['0.650'])
  adapter.dispose()
})

test('uses the hero density and a composer-safe Rhodes Island stage independently', async () => {
  const { dom, scroller, step } = fixture()
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 1080 })
  scroller.innerHTML = `<section data-phase="hero">
    <span data-slot="conversation.hero.brand.mark"><svg></svg></span>
    <h1>探索未至之境</h1>
    <div data-composer-seat></div>
  </section>`
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'light',
    heroParticleDensity: 'dense',
  })
  assert.equal(adapter.inspect().particles, 484)
  assert.ok(adapter.inspect().heroSize >= 450 && adapter.inspect().heroSize <= 454)

  scroller.replaceChildren(Object.assign(dom.window.document.createElement('article'), { textContent: '第一条回复' }))
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  step(0)
  assert.equal(adapter.inspect().hero, false)
  for (let index = 0; index < 70; index += 1) step(16)
  assert.equal(adapter.inspect().particles, 289)
  assert.equal(adapter.inspect().density, 'light')
  adapter.dispose()
})

test('pauses while hidden or offscreen and resolves an interrupted resize at its final anchor', async () => {
  const { dom, step } = fixture()
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let operationWidth = 1440
  operation.getBoundingClientRect = () => ({ left: 0, top: 0, width: operationWidth, height: 800 })
  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }
  let intersectionCallback
  dom.window.IntersectionObserver = class {
    constructor(callback) { intersectionCallback = callback }
    observe() {}
    disconnect() {}
  }
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  adapter.update({ enabled: true, texture: 'full', motion: 'full' })

  operationWidth = 1200
  resizeCallback([])
  step()
  assert.equal(adapter.inspect().resizing, true)
  assert.equal(adapter.inspect().layoutPhase, null)
  assert.equal(adapter.inspect().layoutReassemblies, 0)

  intersectionCallback([{ isIntersecting: false, intersectionRatio: 0 }])
  assert.equal(adapter.inspect().suspended, true)
  intersectionCallback([{ isIntersecting: true, intersectionRatio: 1 }])
  assert.equal(adapter.inspect().suspended, true)

  await new Promise(resolve => dom.window.setTimeout(resolve, 170))
  step()
  step()
  assert.equal(adapter.inspect().suspended, false)
  assert.equal(adapter.inspect().resizing, false)
  assert.equal(adapter.inspect().fieldWidth, 1200)
  assert.equal(adapter.inspect().layoutPhase, null)
  assert.equal(adapter.inspect().layoutReassemblies, 0)
  Object.defineProperty(dom.window.document, 'visibilityState', { configurable: true, value: 'hidden' })
  dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'))
  assert.equal(adapter.inspect().suspended, true)
  Object.defineProperty(dom.window.document, 'visibilityState', { configurable: true, value: 'visible' })
  dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'))
  assert.equal(adapter.inspect().suspended, false)
  adapter.dispose()
})

test('uses the same single-commit resize transaction in reduced-motion mode', async () => {
  const { dom, step } = fixture(1440, true)
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let operationWidth = 1440
  operation.getBoundingClientRect = () => ({ left: 0, top: 0, width: operationWidth, height: 800 })
  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }
  let paintedAlphas = []
  let paintPasses = 0
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() { paintedAlphas = []; paintPasses += 1 },
    beginPath() {},
    arc() {},
    fill() {},
    set fillStyle(value) {
      paintedAlphas.push(Number(value.match(/,([0-9.]+)\)$/)?.[1] || 0))
    },
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
    particlePattern: 'orthogonal',
  })

  const initialPaintPasses = paintPasses
  operationWidth = 1200
  resizeCallback([])
  step(16)
  assert.equal(adapter.inspect().resizing, true)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hasAttribute('data-prts-resizing'), true)
  assert.equal(dom.window.document.documentElement.hasAttribute('data-prts-resizing'), false)
  for (let index = 0; index < 7; index += 1) step(16)
  assert.equal(paintPasses, initialPaintPasses)
  assert.equal(adapter.inspect().layoutPhase, null)

  await new Promise(resolve => dom.window.setTimeout(resolve, 180))
  step()
  step()
  assert.equal(paintPasses, initialPaintPasses + 1)
  assert.ok(Math.max(...paintedAlphas) > 0.1)
  assert.equal(adapter.inspect().fieldWidth, 1200)
  assert.equal(adapter.inspect().layoutPhase, null)
  assert.equal(adapter.inspect().layoutReassemblies, 0)
  adapter.dispose()
})

test('queues density reassembly behind faction travel and crossfades in reduced-motion mode', async () => {
  const { dom, scroller, step } = fixture()
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  const standard = {
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
  }
  adapter.update(standard)
  scroller.scrollTop = 824
  scroller.dispatchEvent(new dom.window.Event('scroll'))
  adapter.update({ ...standard, conversationParticleDensity: 'ultra' })
  await new Promise(resolve => dom.window.setTimeout(resolve, 200))
  assert.ok(adapter.inspect().transition)
  assert.equal(adapter.inspect().densityTransition, null)
  assert.equal(adapter.inspect().densityPending, true)
  for (let index = 0; index < 70; index += 1) step(16)
  assert.deepEqual(adapter.inspect().densityTransition, { mode: 'reassemble', from: 400, to: 625 })
  for (let index = 0; index < 55; index += 1) step(16)
  assert.equal(adapter.inspect().particles, 625)
  assert.equal(adapter.inspect().segment, 1)
  adapter.dispose()

  const reducedFixture = fixture(1440, true)
  const reducedAdapter = createParticleFieldAdapter({ document: reducedFixture.dom.window.document, window: reducedFixture.dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  reducedAdapter.update({ ...standard, motion: 'system' })
  reducedAdapter.update({ ...standard, motion: 'system', conversationParticleDensity: 'ultra' })
  await new Promise(resolve => reducedFixture.dom.window.setTimeout(resolve, 200))
  assert.deepEqual(reducedAdapter.inspect().densityTransition, { mode: 'crossfade', from: 400, to: 625 })
  for (let index = 0; index < 12; index += 1) reducedFixture.step(16)
  assert.equal(reducedAdapter.inspect().particles, 625)
  reducedAdapter.dispose()
})

test('trims transparent emblem padding before fitting the optical stage', () => {
  const width = 12
  const height = 10
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 3; y <= 8; y += 1) {
    for (let x = 2; x <= 9; x += 1) pixels[(y * width + x) * 4 + 3] = 255
  }
  assert.deepEqual(findAlphaBounds(pixels, width, height), {
    left: 2, top: 3, right: 9, bottom: 8, width: 8, height: 6,
  })
  assert.equal(findAlphaBounds(new Uint8Array(width * height), width, height), null)
})

test('creates deterministic complete orthogonal lattices with density-driven size and count', () => {
  const width = 96
  const height = 96
  const alpha = new Uint8Array(width * height)
  for (let y = 10; y < 86; y += 1) {
    for (let x = 10; x < 86; x += 1) alpha[y * width + x] = 255
  }
  const mask = { width, height, alpha }
  const counts = []
  const radii = []
  for (const density of ['sparse', 'light', 'standard', 'dense', 'ultra']) {
    const targets = createOrthogonalTargets(mask, density)
    assert.deepEqual(createOrthogonalTargets(mask, density), targets)
    assert.equal(new Set(targets.map(point => point.latticeColumn + ':' + point.latticeRow)).size, targets.length)
    for (const point of targets) {
      const x = Math.round(point.x * width + width / 2)
      const y = Math.round(point.y * height + height / 2)
      assert.ok(alpha[y * width + x] > 40)
    }
    counts.push(targets.length)
    radii.push(PARTICLE_DENSITY_PROFILES[density].radius)
  }
  assert.deepEqual([...counts].sort((left, right) => left - right), counts)
  assert.deepEqual([...radii].sort((left, right) => right - left), radii)
})

test('covers every significant structure in all five official emblem masks', async () => {
  const definitions = [
    ['rhodes-island', 0.86, [963, 1215, 1578, 2023, 2604]],
    ['lungmen', 0.84, [916, 1152, 1482, 1895, 2470]],
    ['penguin-logistics', 0.87, [1052, 1322, 1710, 2201, 2860]],
    ['rhine-lab', 0.87, [714, 904, 1172, 1507, 1952]],
    ['reunion', 0.85, [383, 492, 625, 811, 1030]],
  ]
  const densities = ['sparse', 'light', 'standard', 'dense', 'ultra']
  for (const [key, opticalScale, expectedCounts] of definitions) {
    const input = await readFile(new URL('../src/assets/faction-emblems/' + key + '.png', import.meta.url))
    const mask = createExactEmblemMask(input, { opticalScale })
    const counts = []
    for (const density of densities) {
      const coverage = inspectOrthogonalCoverage(mask, density)
      counts.push(coverage.targets.length)
      assert.equal(coverage.coveredComponents, coverage.requiredComponents, key + '/' + density)
      assert.deepEqual(coverage.missingComponents, [])
    }
    assert.deepEqual(counts, expectedCounts)
  }
})

test('ignores retired algorithm preferences and remains orthogonal', () => {
  const { dom } = fixture()
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window, emblem: '<svg />', emblemMasks: masksFor() })
  const preferences = {
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particlePattern: 'organic',
  }
  adapter.update(preferences)
  const population = adapter.inspect().particles
  adapter.update({ ...preferences, particlePattern: 'hex' })
  assert.equal(adapter.inspect().densityPending, false)
  assert.equal(adapter.inspect().pattern, 'orthogonal')
  assert.equal(adapter.inspect().particles, population)
  adapter.dispose()
})


test('never substitutes a simplified emblem when exact mask data is unavailable', () => {
  const { dom } = fixture()
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblems: [{ key: 'rhodes-island', label: '罗德岛', source: 'data:image/png;base64,AA==' }],
    emblemMasks: [],
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'reduced',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particlePattern: 'orthogonal',
  })
  const state = adapter.inspect()
  assert.equal(state.phase, 'error')
  assert.equal(state.error, '徽记资源异常')
  assert.equal(state.particles, 0)
  assert.equal(state.appliedPattern, null)
  adapter.dispose()
})

test('renders visibly aligned canvas coordinates for the orthogonal algorithm', () => {
  const { dom, step } = fixture(1440, true)
  let arcs = []
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() { arcs = [] },
    beginPath() {},
    arc(x, y) { arcs.push([x, y]) },
    fill() {},
    set fillStyle(value) {},
  })
  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
  })
  step(16)
  const state = adapter.inspect()
  const rows = new Set(arcs.map(([, y]) => y.toFixed(2)))
  const columns = new Set(arcs.map(([x]) => x.toFixed(2)))
  assert.equal(state.phase, 'applied')
  assert.equal(state.appliedPattern, 'orthogonal')
  assert.ok(rows.size < state.particles / 4)
  assert.ok(columns.size < state.particles / 4)
  adapter.dispose()
})
test('freezes rapid resize bursts, preserves the backing store, and commits the final size once', async () => {
  const { dom, step } = fixture()
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let operationWidth = 1440
  let operationHeight = 800
  operation.getBoundingClientRect = () => ({ left: 0, top: 0, width: operationWidth, height: operationHeight })

  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }

  let backingStoreUpdates = 0
  let arcsSinceClear = 0
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() { backingStoreUpdates += 1 },
    clearRect() { arcsSinceClear = 0 },
    beginPath() {},
    arc() { arcsSinceClear += 1 },
    fill() {},
    set fillStyle(value) {},
  })

  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particlePattern: 'orthogonal',
  })

  const initial = adapter.inspect()
  const initialBackingStoreUpdates = backingStoreUpdates
  assert.equal(initial.emblemKey, 'rhodes-island')
  assert.equal(initial.segment, 0)
  assert.equal(initial.pattern, 'orthogonal')

  operationWidth = 1340
  resizeCallback([{ target: operation, contentRect: { width: 1340, height: 800 } }])
  step(16)
  assert.equal(adapter.inspect().resizePending, true)
  assert.equal(adapter.inspect().resizing, true)
  assert.equal(adapter.inspect().layoutPhase, null)
  assert.equal(adapter.inspect().densityTransition, null)
  assert.equal(adapter.inspect().layoutReassemblies, 0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hasAttribute('data-prts-resizing'), true)
  assert.equal(dom.window.document.documentElement.hasAttribute('data-prts-resizing'), false)

  arcsSinceClear = 0
  for (const nextWidth of [1260, 1160]) {
    operationWidth = nextWidth
    resizeCallback([{ target: operation, contentRect: { width: nextWidth, height: 800 } }])
    step(16)
    assert.equal(arcsSinceClear, 0, 'particle painting stays frozen throughout the resize burst')
    assert.equal(backingStoreUpdates, initialBackingStoreUpdates)
    assert.equal(adapter.inspect().particles, initial.particles)
    assert.equal(adapter.inspect().emblemKey, initial.emblemKey)
    assert.equal(adapter.inspect().segment, initial.segment)
    assert.equal(adapter.inspect().fieldWidth, 1440)
  }

  assert.equal(adapter.inspect().canvasWidth, 1440)
  operationWidth = 1200
  operationHeight = 720
  resizeCallback([{ target: operation, contentRect: { width: 1200, height: 720 } }])
  step(16)
  assert.equal(adapter.inspect().resizeObservations, 4)
  assert.equal(backingStoreUpdates, initialBackingStoreUpdates)

  await new Promise(resolve => dom.window.setTimeout(resolve, 180))
  step()
  step()
  const settled = adapter.inspect()
  assert.ok(arcsSinceClear > 0)
  assert.equal(backingStoreUpdates, initialBackingStoreUpdates + 1)
  assert.equal(settled.canvasHeight, 720)
  assert.equal(settled.fieldHeight, 720)
  assert.equal(settled.canvasWidth, 1200)
  assert.equal(settled.fieldWidth, 1200)
  assert.equal(settled.resizePending, false)
  assert.equal(settled.resizeCommits, 1)
  assert.equal(settled.densityTransition, null)
  assert.equal(settled.layoutPending, false)
  assert.equal(settled.layoutReassemblies, 0)
  assert.equal(settled.emblemKey, initial.emblemKey)
  assert.equal(settled.layoutPhase, null)
  assert.equal(settled.segment, initial.segment)
  assert.equal(settled.pattern, initial.pattern)
  adapter.dispose()
})

test('keeps the normalized particle population fixed through the resize freeze and final commit', async () => {
  const { dom, step } = fixture(1440)
  const operation = dom.window.document.querySelector('[data-prts-region="operation"]')
  let operationWidth = 1000
  operation.getBoundingClientRect = () => ({ left: 0, top: 0, width: operationWidth, height: 800 })

  let resizeCallback
  dom.window.ResizeObserver = class {
    constructor(callback) { resizeCallback = callback }
    observe() {}
    disconnect() {}
  }

  let paintedAlphas = []
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {},
    clearRect() { paintedAlphas = [] },
    beginPath() {},
    arc() {},
    fill() {},
    set fillStyle(value) {
      paintedAlphas.push(Number(value.match(/,([0-9.]+)\)$/)?.[1] || 0))
    },
  })

  const adapter = createParticleFieldAdapter({
    document: dom.window.document,
    window: dom.window,
    emblem: '<svg />',
    emblemMasks: masksFor(),
  })
  adapter.update({
    enabled: true,
    texture: 'full',
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particlePattern: 'orthogonal',
  })
  const initialCount = adapter.inspect().particles
  assert.equal(initialCount, 400)

  operationWidth = 1200
  resizeCallback([{ target: operation, contentRect: { width: 1200, height: 800 } }])
  for (let index = 0; index < 12; index += 1) step(16)
  const whilePanelMoves = adapter.inspect()
  assert.equal(whilePanelMoves.resizing, true)
  assert.equal(whilePanelMoves.layoutPhase, null)
  assert.equal(whilePanelMoves.particles, 400)
  assert.ok(paintedAlphas.filter(alpha => alpha > 0.001).length === initialCount)
  await new Promise(resolve => dom.window.setTimeout(resolve, 180))
  step()
  step()

  const settled = adapter.inspect()
  assert.equal(settled.particles, 400)
  assert.equal(settled.densityTransition, null)
  assert.equal(settled.layoutPhase, null)
  assert.equal(settled.layoutReassemblies, 0)
  assert.equal(settled.resizeCommits, 1)
  assert.equal(settled.fieldWidth, 1200)
  assert.equal(paintedAlphas.length, 400)
  assert.ok(
    paintedAlphas.filter(alpha => alpha > 0.001).length === initialCount,
    'the complete population should be visible immediately after the final size commit',
  )
  adapter.dispose()
})


test("uses the density radius and stable alpha across message and composer surfaces", () => {
  const snapshots = []
  for (const [scheme, expectedAlpha, expectedRadius] of [
    ["dark", "0.72", "1.040"],
    ["light", "0.66", "1.165"],
  ]) {
    const { dom, step } = fixture(1440, true)
    dom.window.document.documentElement.dataset.prtsScheme = scheme
    const scroller = dom.window.document.querySelector("[data-conversation-scroll]")
    scroller.insertAdjacentHTML("beforeend", '<article data-message-role="user">提问</article><div data-composer-seat>输入</div>')
    let radii = []
    let fillStyles = []
    dom.window.CanvasRenderingContext2D = class {}
    dom.window.HTMLCanvasElement.prototype.getContext = () => ({
      setTransform() {},
      clearRect() { radii = []; fillStyles = [] },
      beginPath() {},
      arc(x, y, radius) { radii.push(radius) },
      fill() {},
      set fillStyle(value) { fillStyles.push(value) },
    })
    const adapter = createParticleFieldAdapter({
      document: dom.window.document,
      window: dom.window,
      emblem: "<svg />",
      emblemMasks: masksFor(),
    })
    adapter.update({
      enabled: true,
      texture: "full",
      motion: "system",
      conversationParticleDensity: "sparse",
      heroParticleDensity: "light",
    })
    step(16)
    const uniqueRadii = [...new Set(radii.map(value => value.toFixed(3)))]
    const uniqueAlphas = [...new Set(fillStyles.map(value => value.match(/,([0-9.]+)\)$/)?.[1]))]
    assert.deepEqual(uniqueRadii, [expectedRadius])
    assert.deepEqual(uniqueAlphas, [expectedAlpha])
    snapshots.push({ scheme, uniqueRadii, uniqueAlphas })
    adapter.dispose()
  }
  assert.equal(snapshots.length, 2)
})

test('keeps the fresh-session emblem size continuous across the former phone breakpoint', () => {
  const heroSizeAt = width => {
    const { dom, scroller } = fixture(width, true)
    scroller.innerHTML = `<section data-phase="hero">
      <span data-slot="conversation.hero.brand.mark"><svg></svg></span>
      <div data-composer-seat></div>
    </section>`
    const adapter = createParticleFieldAdapter({
      document: dom.window.document,
      window: dom.window,
      emblem: '<svg />',
      emblemMasks: masksFor(),
    })
    adapter.update({
      enabled: true,
      texture: 'full',
      motion: 'system',
      conversationParticleDensity: 'standard',
      heroParticleDensity: 'standard',
    })
    const size = adapter.inspect().heroSize
    adapter.dispose()
    return size
  }

  const sizes = [639, 640, 641].map(heroSizeAt)
  assert.ok(sizes.every(Number.isFinite))
  assert.ok(Math.abs(sizes[1] - sizes[0]) < 1)
  assert.ok(Math.abs(sizes[2] - sizes[1]) < 1)
})

test('hero and mixed conversation configuration are independent and restore built-ins', () => {
  const { dom, scroller, step } = fixture()
  const builtin = {kind:'builtin',key:'rhodes-island',label:'罗德岛'}
  const adapter = createParticleFieldAdapter({ document: dom.window.document, window: dom.window,
    emblems: [builtin], emblemMasks: masksFor() })
  const preferences = { enabled:true, texture:'full', motion:'system', conversationParticleDensity:'standard', heroParticleDensity:'standard' }
  adapter.update(preferences)
  const original = adapter.inspect().targetParticles
  const points = Array.from({length:12},(_,i)=>({x:(i%4-2)/10,y:(Math.floor(i/4)-1)/10,kind:'fill',latticeRow:Math.floor(i/4),latticeColumn:i%4,component:0}))
  const custom = {kind:'custom',key:'custom',label:'上传图案',targets:Object.fromEntries(['sparse','light','standard','dense','ultra'].map(d=>[d,points]))}
  adapter.setCustomEmblemConfiguration({version:2,hero:custom,conversation:[builtin]})
  assert.equal(adapter.inspect().emblemKey,'rhodes-island')
  assert.equal(adapter.inspect().targetParticles,original)
  adapter.setCustomEmblemConfiguration({version:2,hero:null,conversation:[custom,builtin]})
  assert.equal(adapter.inspect().emblemKey,'custom')
  assert.equal(adapter.inspect().particles,12)
  scroller.scrollTop = 824;scroller.dispatchEvent(new dom.window.Event('scroll'));step(16);step(1000)
  assert.equal(adapter.inspect().emblemKey,'rhodes-island')
  assert.equal(adapter.inspect().targetParticles,original)
  scroller.scrollTop = 1648;scroller.dispatchEvent(new dom.window.Event('scroll'));step(16);step(1000)
  assert.equal(adapter.inspect().emblemKey,'custom')
  const hero=dom.window.document.createElement('div');hero.setAttribute('data-slot','conversation.hero.brand.mark')
  scroller.prepend(hero);adapter.update(preferences)
  assert.equal(adapter.inspect().hero,true)
  assert.equal(adapter.inspect().emblemKey,'rhodes-island')
  adapter.setCustomEmblemConfiguration({version:2,hero:custom,conversation:[builtin]})
  assert.equal(adapter.inspect().emblemKey,'custom')
  assert.equal(adapter.inspect().targetParticles,12)
  adapter.setCustomEmblemConfiguration({version:2,hero:null,conversation:[builtin]})
  assert.equal(adapter.inspect().emblemKey,'rhodes-island')
  adapter.dispose();dom.window.close()
})

test('Baker suspends invisible conversation particles and restores hero and classic fields', () => {
  const {dom,scroller,step,pendingFrames}=fixture()
  const adapter=createParticleFieldAdapter({document:dom.window.document,window:dom.window,emblems:[{key:'rhodes-island',label:'罗德岛'}],emblemMasks:masksFor()})
  const baker={enabled:true,texture:'full',motion:'full',conversationStyle:'deck-chat',heroParticleDensity:'standard',conversationParticleDensity:'standard'}
  adapter.update(baker);step();step()
  assert.equal(adapter.inspect().enabled,false)
  assert.equal(adapter.inspect().particles,0)
  assert.equal(adapter.inspect().targetParticles,0)
  assert.equal(adapter.inspect().suspended,true)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,true)
  scroller.scrollTop=1600;scroller.dispatchEvent(new dom.window.Event('scroll'))
  const move=new dom.window.Event('pointermove');Object.assign(move,{clientX:200,clientY:200})
  dom.window.document.querySelector('main').dispatchEvent(move)
  assert.equal(adapter.inspect().pointer.active,false)
  assert.equal(pendingFrames(),0)
  const hero=dom.window.document.createElement('div');hero.dataset.slot='conversation.hero.brand.mark';scroller.prepend(hero)
  adapter.update(baker);step()
  assert.equal(adapter.inspect().hero,true)
  assert.equal(adapter.inspect().enabled,true)
  assert.ok(adapter.inspect().particles>0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,false)
  hero.remove();adapter.update(baker);step()
  assert.equal(adapter.inspect().particles,0)
  assert.equal(adapter.inspect().transition,null)
  assert.equal(pendingFrames(),0)
  adapter.update({...baker,conversationStyle:'native'});step()
  assert.equal(adapter.inspect().enabled,true)
  assert.ok(adapter.inspect().particles>0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,false)
  adapter.dispose();dom.window.close()
})

test('Classic emblem switch suspends the body field independently of the hero', () => {
  const {dom,scroller,step,pendingFrames}=fixture()
  const adapter=createParticleFieldAdapter({document:dom.window.document,window:dom.window,emblems:[{key:'rhodes-island',label:'罗德岛'}],emblemMasks:masksFor()})
  const baker={enabled:true,texture:'full',motion:'full',conversationStyle:'native',conversationEmblem:false,heroParticleDensity:'standard',conversationParticleDensity:'standard'}
  adapter.update(baker);step();step()
  assert.equal(adapter.inspect().enabled,false)
  assert.equal(adapter.inspect().particles,0)
  assert.equal(adapter.inspect().targetParticles,0)
  assert.equal(adapter.inspect().suspended,true)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,true)
  scroller.scrollTop=1600;scroller.dispatchEvent(new dom.window.Event('scroll'))
  const move=new dom.window.Event('pointermove');Object.assign(move,{clientX:200,clientY:200})
  dom.window.document.querySelector('main').dispatchEvent(move)
  assert.equal(adapter.inspect().pointer.active,false)
  assert.equal(pendingFrames(),0)
  const hero=dom.window.document.createElement('div');hero.dataset.slot='conversation.hero.brand.mark';scroller.prepend(hero)
  adapter.update(baker);step()
  assert.equal(adapter.inspect().hero,true)
  assert.equal(adapter.inspect().enabled,true)
  assert.ok(adapter.inspect().particles>0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,false)
  hero.remove();adapter.update(baker);step()
  assert.equal(adapter.inspect().particles,0)
  assert.equal(adapter.inspect().transition,null)
  assert.equal(pendingFrames(),0)
  adapter.update({...baker,conversationEmblem:true});step()
  assert.equal(adapter.inspect().enabled,true)
  assert.ok(adapter.inspect().particles>0)
  assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]').hidden,false)
  adapter.dispose();dom.window.close()
})

test('hides the reused hero canvas when navigating to a disabled body field', async () => {
  for (const options of [{conversationStyle:'native',conversationEmblem:false},{conversationStyle:'deck-chat'}]) {
    const {dom,scroller,step}=fixture()
    const hero=dom.window.document.createElement('div')
    hero.dataset.slot='conversation.hero.brand.mark'
    scroller.prepend(hero)
    const adapter=createParticleFieldAdapter({document:dom.window.document,window:dom.window,emblem:'<svg />',emblemMasks:masksFor()})
    adapter.update({enabled:true,texture:'full',motion:'full',...options})
    const canvas=dom.window.document.querySelector('[data-prts-particle-layer]')
    assert.equal(canvas.hidden,false)
    const replacement=scroller.cloneNode(true)
    replacement.querySelector('[data-slot]').remove()
    scroller.replaceWith(replacement)
    await new Promise(resolve=>dom.window.setTimeout(resolve,0))
    step()
    assert.equal(dom.window.document.querySelector('[data-prts-particle-layer]'),canvas)
    assert.equal(adapter.inspect().hero,false)
    assert.equal(adapter.inspect().particles,0)
    assert.equal(canvas.hidden,true)
    adapter.dispose();dom.window.close()
  }
})

test('hero contrast requires a visible conversation background and follows the hero exit', async () => {
  const { dom, scroller, step } = fixture()
  const root = dom.window.document.documentElement
  const gradients = []
  dom.window.CanvasRenderingContext2D = class {}
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, fillRect() {},
    createRadialGradient(...args) {
      gradients.push(args)
      return { addColorStop() {} }
    },
  })
  scroller.innerHTML = '<section data-phase="hero"><span data-slot="conversation.hero.brand.mark"></span><div data-composer-seat></div></section>'
  const adapter = createParticleFieldAdapter({document:dom.window.document,window:dom.window,emblemMasks:masksFor()})
  const prefs = {enabled:true,texture:'full',motion:'system',backgroundMode:'split',heroContrast:true}
  try {
    root.setAttribute('data-prts-background-sidebar','')
    adapter.update(prefs)
    assert.equal(adapter.inspect().heroContrast,0)
    assert.equal(gradients.length, 0)
    root.setAttribute('data-prts-background-conversation','')
    adapter.update(prefs)
    step()
    const [x, y, , cx, cy, radius] = gradients.at(-1)
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && radius > 0)
    assert.deepEqual([x, y], [cx, cy])
    assert.equal(adapter.inspect().heroContrast,1)
    adapter.update({...prefs,heroContrast:false})
    assert.equal(adapter.inspect().heroContrast,0)
    adapter.update(prefs)
    scroller.innerHTML='<div>正文</div>'
    await new Promise(resolve=>setTimeout(resolve,0))
    step(0); step(300)
    assert.ok(adapter.inspect().heroContrast < 1)
    step(2000)
    assert.equal(adapter.inspect().heroContrast,0)
  } finally { adapter.dispose(); dom.window.close() }
})

test('scheme repaint recolors a paused canvas without restarting particle motion', () => {
  const {dom,scroller,pendingFrames}=fixture()
  const fills=[]
  dom.window.CanvasRenderingContext2D=class {}
  dom.window.HTMLCanvasElement.prototype.getContext=()=>({setTransform(){},clearRect(){},beginPath(){},arc(){},fill(){},set fillStyle(v){fills.push(v)}})
  const adapter=createParticleFieldAdapter({document:dom.window.document,window:dom.window,emblems:[{key:'rhodes-island',label:'罗德岛'}],emblemMasks:masksFor()})
  try {
    dom.window.document.documentElement.dataset.prtsScheme='dark'
    adapter.update({enabled:true,texture:'full',motion:'system',conversationParticleDensity:'sparse',heroParticleDensity:'light'})
    const dark=fills.at(-1)
    adapter.setSchemeTransitionActive(true)
    assert.equal(pendingFrames(),0)
    dom.window.document.documentElement.dataset.prtsScheme='light'
    adapter.repaintScheme()
    assert.notEqual(fills.at(-1),dark)
    assert.equal(adapter.inspect().schemeTransitionPaused,true)
    assert.equal(pendingFrames(),0)
  } finally {adapter.dispose();dom.window.close()}
})
