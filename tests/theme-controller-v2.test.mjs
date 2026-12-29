import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import test from 'node:test'

import { createThemeController } from '../src/client/theme-controller-v2.js'

const enabled = {
  version: 12,
  enabled: true,
  texture: 'full',
  glass: 'standard',
  motion: 'system',
  sessionGlow: false,
  sessionFlowPalette: 'alert',
  sessionFlowSpeed: 1.75,
  conversationStyle: 'deck-chat',
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((next, fail) => {
    resolve = next
    reject = fail
  })
  return { promise, resolve, reject }
}

function createDom({ reduced = false, width = 1200, height = 800 } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true })
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: height })
  dom.window.matchMedia = query => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    addEventListener() {},
    removeEventListener() {},
  })
  return dom
}

function installViewTransitions(dom) {
  const animations = []
  const transitions = []
  dom.window.Element.prototype.animate = function (keyframes, options) {
    const finished = deferred()
    const record = { element: this, keyframes, options, finished, cancelled: 0 }
    animations.push(record)
    return {
      finished: finished.promise,
      effect: { setKeyframes(frames) { record.keyframes = frames } },
      set currentTime(value) { record.currentTime = value },
      cancel() { record.cancelled += 1 },
    }
  }
  dom.window.document.startViewTransition = update => {
    const finished = deferred()
    const updateCallbackDone = Promise.resolve().then(update)
    const record = { finished, updateCallbackDone, skipped: 0 }
    transitions.push(record)
    return {
      ready: updateCallbackDone,
      updateCallbackDone,
      finished: finished.promise,
      skipTransition() { record.skipped += 1 },
    }
  }
  return { animations, transitions }
}

function settle() {
  return new Promise(resolve => setTimeout(resolve, 0))
}

test('reveals the requested theme before host confirmation with one soft View Transition boundary', async t => {
  const dom = createDom()
  const host = deferred()
  const transitionStates = []
  let current = 'dark'
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service: {
      getTheme: () => current,
      setTheme(id) {
        return host.promise.then(() => { current = id })
      },
    },
    onTransitionStateChange: active => transitionStates.push(active),
  })
  t.after(() => controller.dispose())
  controller.apply(enabled)
  const root = dom.window.document.documentElement
  assert.equal(root.dataset.prtsConversationStyle, 'deck-chat')
  assert.equal(root.dataset.prtsSessionGlow, 'off')
  assert.equal(root.dataset.prtsSessionFlowPalette, 'alert')
  assert.equal(root.dataset.prtsSessionFlowSpeed, '1.75')
  assert.equal(root.style.getPropertyValue('--prts-session-flow-back'), '#ffc0b8')
  assert.equal(root.style.getPropertyValue('--prts-session-flow-core'), '#ee625a')
  assert.equal(root.style.getPropertyValue('--prts-session-flow-front'), '#db5b8c')

  const request = controller.setTheme('light', { animate: true, origin: { x: 30, y: 40 } })
  controller.sync('light')
  assert.equal(root.dataset.prtsScheme, 'dark')
  assert.equal(records.transitions.length, 1)
  await settle()
  assert.equal(root.dataset.prtsScheme, 'light')
  assert.equal(current, 'dark')
  assert.equal(dom.window.document.querySelector('[data-prts-scheme-reveal]')?.getAttribute('data-prts-scheme-reveal'), 'light')
  assert.equal(root.getAttribute('data-prts-scheme-transition'), 'light')
  assert.equal(root.getAttribute('data-prts-scheme-transition-mode'), 'view')
  assert.equal(root.style.getPropertyValue('--prts-scheme-origin-x'), '30px')
  assert.equal(root.style.getPropertyValue('--prts-scheme-origin-y'), '40px')
  assert.equal(root.style.getPropertyValue('--prts-scheme-duration'), '480ms')
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '-32px')
  assert.equal(records.transitions.length, 1)
  assert.equal(records.animations.length, 7)
  const clip = records.animations.find(record => record.options.pseudoElement === '::view-transition-new(root)')
  const edge = records.animations.find(record => record.options.pseudoElement === '::view-transition-group(prts-scheme-edge)')
  const grid = records.animations.find(record => record.options.pseudoElement === '::view-transition-new(prts-scheme-grid)')
  assert.equal(clip.keyframes[0].clipPath, 'inset(0 1232px 0 0)')
  assert.equal(clip.keyframes.at(-1).clipPath, 'inset(0 0px 0 0)')
  assert.equal(clip.options.duration, 480)
  assert.equal(clip.options.easing, 'cubic-bezier(.4, 0, .2, 1)')
  assert.equal(edge.keyframes[0].translate, '-32px 0px')
  assert.equal(edge.keyframes.at(-1).translate, '1232px 0px')
  assert.equal(grid.keyframes[0].backgroundPosition, '252px 0px')
  assert.equal(grid.keyframes.at(-1).backgroundPosition, '-1012px 0px')
  assert.deepEqual(transitionStates, [true])

  host.resolve()
  for (const record of records.animations) record.finished.resolve()
  assert.equal(await request, 'light')
  assert.equal(records.transitions[0].skipped, 1)
  assert.equal(root.hasAttribute('data-prts-scheme-transition'), false)
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '')
  assert.deepEqual(transitionStates, [true, false])
})

test('scrubs an interactive reveal while the host theme request is still pending', async t => {
  const dom = createDom()
  const host = deferred()
  let current = 'dark'
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service: {
      getTheme: () => current,
      setTheme(id) { return host.promise.then(() => { current = id }) },
    },
  })
  t.after(() => controller.dispose())
  controller.apply(enabled)
  const root = dom.window.document.documentElement

  const gesture = controller.beginThemeTransition('light', { progress: .1 })
  await settle()
  gesture.update(.63)
  assert.equal(root.dataset.prtsScheme, 'light')
  assert.equal(current, 'dark')
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '120px', 'drag must not invalidate inherited root variables')
  assert.equal(records.animations[0].currentTime, records.animations[0].options.duration * .63)
  assert.equal(root.getAttribute('data-prts-scheme-transition-armed'), '')
  assert.equal(records.animations.length, 7)

  const result = gesture.finish(true)
  await settle()
  for (const record of records.animations) record.finished.resolve()
  host.resolve()
  assert.equal(await result, 'light')
  assert.equal(current, 'light')
})

test('uses the compact reveal duration on phone viewports', async t => {
  const dom = createDom({ width: 390, height: 844 })
  let current = 'dark'
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service: {
      getTheme: () => current,
      setTheme(id) { current = id },
    },
  })
  t.after(() => controller.dispose())
  controller.apply(enabled)

  const request = controller.setTheme('light', { animate: true })
  await settle()
  const completion = records.animations.filter(record => record.options.duration === 351)
  const clip = completion.find(record => record.options.pseudoElement)
  assert.equal(clip.keyframes.at(-1).clipPath, 'inset(0 0px 0 0)')
  for (const record of completion) record.finished.resolve()
  assert.equal(await request, 'light')
})

test('tracks an interactive boundary in both directions and rolls back below 15 percent', async t => {
  const dom = createDom()
  let current = 'dark'
  let hostCommits = 0
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service: {
      getTheme: () => current,
      setTheme(id) {
        hostCommits += 1
        current = id
      },
    },
  })
  t.after(() => controller.dispose())
  controller.apply(enabled)
  const root = dom.window.document.documentElement

  const gesture = controller.beginThemeTransition('light', {
    origin: { x: 30, y: 40 },
    progress: .1,
  })
  await settle()
  assert.equal(root.dataset.prtsScheme, 'light')
  assert.equal(root.getAttribute('data-prts-scheme-transition-interactive'), '')
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '120px')
  assert.equal(hostCommits, 1)
  const edgeScrub = records.animations.find(record => record.options.pseudoElement === '::view-transition-group(prts-scheme-edge)')
  assert.equal(edgeScrub.keyframes[0].translate, '0px 0px')
  assert.equal(edgeScrub.keyframes.at(-1).translate, '1200px 0px')

  gesture.update(.63)
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '120px', 'drag must not invalidate inherited root variables')
  assert.equal(records.animations[0].currentTime, records.animations[0].options.duration * .63)
  assert.equal(root.style.getPropertyValue('--prts-scheme-control-progress'), '0.1')
  assert.equal(root.getAttribute('data-prts-scheme-transition-armed'), '')
  assert.equal(dom.window.document.querySelector('[data-prts-scheme-reveal-label]')?.textContent, 'CTRL')
  assert.equal(dom.window.document.querySelector('[data-prts-scheme-reveal-value]')?.textContent, '')
  assert.match(records.animations[6].keyframes[0].backgroundImage, /^url\("data:image\/svg\+xml,.*063/)
  assert.equal(dom.window.document.querySelector('[data-prts-scheme-reveal-grid]')?.parentElement?.hasAttribute('data-prts-scheme-reveal-edge'), true)

  const stableStyle = root.style.cssText
  const hudFrames = records.animations[6].keyframes
  gesture.update(.631)
  assert.equal(root.style.cssText, stableStyle, 'same-side dragging leaves root styles untouched')
  assert.equal(records.animations[6].keyframes, hudFrames, 'same percentage reuses the HUD image')
  controller.sync('dark')
  assert.equal(root.dataset.prtsScheme, 'light')
  gesture.update(.14)
  assert.equal(root.style.getPropertyValue('--prts-scheme-reveal-x'), '120px')
  assert.equal(records.animations[0].currentTime, records.animations[0].options.duration * .14)
  assert.equal(root.style.getPropertyValue('--prts-scheme-control-progress'), '0.1')
  assert.equal(root.hasAttribute('data-prts-scheme-transition-armed'), false)
  assert.match(records.animations[6].keyframes[0].backgroundImage, /014/)

  const result = gesture.finish(false)
  await settle()
  const completion = records.animations.filter(record => record.options.duration === 90)
  const clip = completion.find(record => record.options.pseudoElement)
  assert.equal(clip.keyframes.at(-1).clipPath, 'inset(0 1232px 0 0)')
  for (const record of completion) record.finished.resolve()
  assert.equal(await result, 'dark')
  assert.equal(root.dataset.prtsScheme, 'dark')
  assert.equal(hostCommits, 2)
  assert.equal(current, 'dark')
  assert.equal(root.hasAttribute('data-prts-scheme-transition'), false)
  assert.equal(root.style.getPropertyValue('--prts-scheme-control-progress'), '')
  assert.equal(dom.window.document.querySelector('[data-prts-scheme-reveal]'), null)
})

test('commits an interactive reveal above 15 percent through the host authority', async t => {
  const dom = createDom()
  let current = 'dark'
  const hostTargets = []
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service: {
      getTheme: () => current,
      setTheme(id) {
        hostTargets.push(id)
        current = id
      },
    },
  })
  t.after(() => controller.dispose())
  controller.apply(enabled)
  const root = dom.window.document.documentElement

  const gesture = controller.beginThemeTransition('light', { progress: .12 })
  await settle()
  gesture.update(.63)
  const result = gesture.finish(true)
  await settle()
  assert.deepEqual(hostTargets, ['light'])
  const completion = records.animations.filter(record => record.options.duration === 178)
  const clip = completion.find(record => record.options.pseudoElement)
  assert.equal(clip.keyframes.at(-1).clipPath, 'inset(0 0px 0 0)')
  for (const record of completion) record.finished.resolve()

  assert.equal(await result, 'light')
  assert.equal(root.dataset.prtsScheme, 'light')
  assert.equal(root.hasAttribute('data-prts-scheme-transition'), false)
})

test('system motion updates only the enabled theme and never replaces explicit choices', () => {
  const { window } = createDom()
  const media = new window.EventTarget()
  window.matchMedia = () => media
  const change = matches => {
    media.matches = matches
    media.dispatchEvent(new window.Event('change'))
  }
  const controller = createThemeController({ document: window.document, window })
  const root = window.document.documentElement
  controller.apply(enabled)
  change(true)
  assert.equal(root.dataset.prtsMotion, 'reduced')
  controller.apply({ ...enabled, motion: 'on' })
  change(false)
  change(true)
  assert.equal(root.dataset.prtsMotion, 'on')
  controller.apply({ ...enabled, motion: 'reduced' })
  change(false)
  assert.equal(root.dataset.prtsMotion, 'reduced')
  controller.apply(enabled)
  assert.equal(root.dataset.prtsMotion, 'system')
  controller.apply({ enabled: false })
  change(true)
  assert.equal(root.dataset.prtsMotion, undefined)
  controller.apply(enabled)
  assert.equal(root.dataset.prtsMotion, 'reduced')
  controller.dispose()
  change(false)
  assert.equal(root.dataset.prtsMotion, undefined)
})

test('keeps external sync and reduced-motion theme changes instantaneous', async () => {
  const dom = createDom({ reduced: true })
  let current = 'dark'
  let transitions = 0
  const service = {
    getTheme: () => current,
    setTheme(id) { current = id },
  }
  dom.window.document.startViewTransition = () => {
    transitions += 1
    throw new Error('should not start')
  }
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service,
  })
  controller.apply(enabled)
  const root = dom.window.document.documentElement

  controller.sync('light')
  assert.equal(root.dataset.prtsScheme, 'light')
  controller.sync('dark')
  const gesture = controller.beginThemeTransition('light', { progress: .1 })
  gesture.update(.7)
  assert.equal(root.dataset.prtsScheme, 'dark')
  assert.equal(await gesture.finish(true), 'light')
  assert.equal(root.dataset.prtsScheme, 'light')
  assert.equal(transitions, 0)
  controller.dispose()
})

test('keeps the current theme when the host rejects a manual switch', async () => {
  const dom = createDom()
  const service = {
    getTheme: () => 'dark',
    setTheme: () => Promise.reject(new Error('host rejected theme')),
  }
  const records = installViewTransitions(dom)
  const controller = createThemeController({
    document: dom.window.document,
    window: dom.window,
    cssText: '',
    service,
  })
  controller.apply(enabled)
  const root = dom.window.document.documentElement

  assert.equal(await controller.setTheme('light', { animate: true }), 'dark')
  assert.equal(root.dataset.prtsScheme, 'dark')
  assert.equal(root.hasAttribute('data-prts-scheme-transition'), false)
  assert.equal(records.transitions.length, 1)
  assert.equal(records.transitions[0].skipped, 1)
  assert.equal(records.animations.length, 0)
  controller.dispose()
})

for (const accepted of [true, false]) {
  test(`skipped view transitions respect the host's ${accepted ? 'acceptance' : 'rejection'} without a second write`, async t => {
    const dom = createDom()
    const { document } = dom.window
    const host = deferred()
    const writes = []
    const controller = createThemeController({
      document, window: dom.window,
      service: { getTheme: () => 'dark', setTheme(id) { writes.push(id); return host.promise } },
    })
    t.after(() => { controller.dispose(); dom.window.close() })
    dom.window.Element.prototype.animate = () => assert.fail('no animation after a skipped capture')
    document.startViewTransition = update => ({
      ready: Promise.reject(new dom.window.DOMException('skipped', 'AbortError')),
      updateCallbackDone: Promise.resolve().then(update),
      skipTransition() {},
    })
    controller.apply(enabled)
    const request = controller.setTheme('light', { animate: true })
    await settle()
    if (accepted) host.resolve()
    else host.reject(new Error('host rejected theme'))
    const expected = accepted ? 'light' : 'dark'
    assert.equal(await request, expected)
    assert.equal(document.documentElement.dataset.prtsScheme, expected)
    assert.deepEqual(writes, ['light'])
    assert.equal(document.querySelector('[data-prts-scheme-reveal]'), null)
    assert.ok(!document.documentElement.hasAttribute('data-prts-scheme-transition'))
  })
}

test('a second switch before capture cancels the obsolete host write and reveal', async t => {
  const dom = createDom()
  const { document } = dom.window
  const records = installViewTransitions(dom)
  const writes = []
  const controller = createThemeController({
    document, window: dom.window,
    service: { getTheme: () => 'dark', setTheme(id) { writes.push(id) } },
  })
  t.after(() => { controller.dispose(); dom.window.close() })
  controller.apply(enabled)
  const first = controller.setTheme('light', { animate: true })
  const second = controller.setTheme('dark', { animate: true })
  await settle()
  assert.deepEqual(writes, ['dark'])
  assert.equal(records.animations.length, 0)
  assert.deepEqual(await Promise.all([first, second]), ['dark', 'dark'])
  assert.equal(document.documentElement.dataset.prtsScheme, 'dark')
  assert.equal(document.querySelector('[data-prts-scheme-reveal]'), null)
})

test('a browser that cannot start a transition still applies the requested scheme once', async t => {
  const dom = createDom()
  const { document } = dom.window
  const writes = []
  const controller = createThemeController({
    document, window: dom.window,
    service: { getTheme: () => 'dark', setTheme(id) { writes.push(id) } },
  })
  t.after(() => { controller.dispose(); dom.window.close() })
  dom.window.Element.prototype.animate = () => assert.fail('no animation without a capture')
  document.startViewTransition = () => { throw new Error('capture unavailable') }
  controller.apply(enabled)
  assert.equal(await controller.setTheme('light', { animate: true }), 'light')
  assert.deepEqual(writes, ['light'])
  assert.equal(document.documentElement.dataset.prtsScheme, 'light')
  assert.ok(!document.documentElement.hasAttribute('data-prts-scheme-transition'))
})

test('cursor preference follows theme enable, system selection and disposal', () => {
  const dom = createDom()
  const controller = createThemeController({ document: dom.window.document, window: dom.window, cssText: '' })
  const root = dom.window.document.documentElement
  controller.apply({ enabled: true })
  assert.equal(root.dataset.prtsCursor, 'prts')
  controller.apply({ enabled: true, cursor: 'system' })
  assert.equal(root.dataset.prtsCursor, 'system')
  controller.apply({ enabled: false })
  assert.equal(root.hasAttribute('data-prts-cursor'), false)
  controller.apply({ enabled: true })
  controller.dispose()
  assert.equal(root.hasAttribute('data-prts-cursor'), false)
  dom.window.close()
})

test('reserves Baker reply spacing only for individual avatars and clears the state on teardown', t => {
  const dom = createDom()
  const controller = createThemeController({ document: dom.window.document, window: dom.window, cssText: '' })
  t.after(() => controller.dispose())
  const root = dom.window.document.documentElement
  const attribute = 'data-prts-baker-individual-avatars'
  controller.apply(enabled)
  assert.equal(root.hasAttribute(attribute), false)
  controller.apply({ ...enabled, bakerGroupAvatars: false })
  assert.equal(root.hasAttribute(attribute), true)
  controller.apply({ ...enabled, bakerGroupAvatars: true })
  assert.equal(root.hasAttribute(attribute), false)
  controller.apply({ ...enabled, bakerGroupAvatars: false, conversationStyle: 'native' })
  assert.equal(root.hasAttribute(attribute), false)
  controller.apply({ ...enabled, bakerGroupAvatars: false })
  controller.apply({ ...enabled, enabled: false, bakerGroupAvatars: false })
  assert.equal(root.hasAttribute(attribute), false)
  controller.apply({ ...enabled, bakerGroupAvatars: false })
  controller.dispose()
  assert.equal(root.hasAttribute(attribute), false)
})

test('disabling and unloading the production controller release every owned root property', t => {
  const dom = createDom()
  t.after(() => dom.window.close())
  const { document } = dom.window
  const controller = createThemeController({ document, window: dom.window })
  const root = document.documentElement
  root.style.setProperty('--host-color', 'pink')
  const active = { ...enabled, rightSidebarOpacity: .54, rightSidebarBlur: 11, bakerLoading: true }
  for (const stop of [() => controller.apply({ ...active, enabled: false }), () => controller.dispose()]) {
    controller.apply(active)
    assert.equal(root.style.getPropertyValue('--prts-right-sidebar-opacity'), '54%')
    assert.equal(root.style.getPropertyValue('--prts-right-sidebar-blur'), '11px')
    stop()
    assert.deepEqual(Array.from(root.style), ['--host-color'])
    assert.equal(root.style.getPropertyValue('--host-color'), 'pink')
    assert.equal(root.hasAttribute('data-prts-baker-loading'), false)
  }
})

test('reapplying an unchanged theme does not rewrite root attributes or repaint the scheme', () => {
  const dom = createDom()
  const { window } = dom
  const { document } = window
  const schemes = []
  const controller = createThemeController({ document, window, onSchemeChange: value => schemes.push(value) })
  controller.apply(enabled)
  const observer = new window.MutationObserver(() => {})
  observer.observe(document.documentElement, { attributes: true })
  controller.apply({ ...enabled })
  assert.deepEqual(observer.takeRecords().map(record => record.attributeName), [])
  assert.equal(schemes.length, 1)
  observer.disconnect()
  controller.dispose()
  window.close()
})

test('late host reads and scheme events cannot resurrect a disabled theme', async () => {
  const dom = createDom()
  const { window } = dom
  const { document } = window
  const pending = deferred()
  const controller = createThemeController({ document, window, service: { getTheme: () => pending.promise } })
  controller.apply(enabled)
  controller.apply({ enabled: false })
  pending.resolve('dark')
  await pending.promise
  assert.equal(document.documentElement.dataset.prtsScheme, undefined)
  controller.sync('light')
  assert.equal(document.documentElement.dataset.prtsScheme, undefined)
  controller.dispose()
  window.close()
})
