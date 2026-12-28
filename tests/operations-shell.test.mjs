import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import test from 'node:test'
import { createRc7Adapter } from '../src/client/rc7-adapter.js'
import { createOperationsShell } from '../src/client/operations-shell-v2.js'

const fixture = await readFile(new URL('./fixtures/rc7-harness.html', import.meta.url), 'utf8')
const currentFixture = await readFile(new URL('./fixtures/rc2-harness.html', import.meta.url), 'utf8')
const enabled = { version: 9, enabled: true, preset: 'standard-tactical', texture: 'full', glass: 'standard', motion: 'reduced', bootAnimation: true, railDefaultHidden: false, conversationStyle: 'deck-chat' }
const status = { connection: 'connected', connectionLabel: '已连接' }

test('mounts the shell without an operator dossier and restores the host', async t => {
  const dom = new JSDOM(fixture, { url: 'http://localhost/session/op-06', pretendToBeVisual: true })
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 800 })
  const mediaQueries = []
  dom.window.matchMedia = query => {
    const listeners = new Set()
    const result = {
      media: query,
      get matches() { return query.includes('min-width: 1180px') && dom.window.innerWidth >= 1180 },
      addEventListener(type, listener) { if (type === 'change') listeners.add(listener) },
      removeEventListener(type, listener) { if (type === 'change') listeners.delete(listener) },
      dispatch() {
        const event = { matches: result.matches, media: query }
        for (const listener of listeners) listener(event)
      },
    }
    mediaQueries.push(result)
    return result
  }
  const document = dom.window.document
  document.documentElement.dataset.prtsScheme = 'dark'
  const schemeToggles = []
  const schemeInteractions = []
  const schemeDrags = []
  const preferenceUpdates = []
  let disabled = 0
  let geometryFrame
  let geometryDisposed = 0
  const hostGeometry = {
    start(frame) {
      geometryFrame = frame
      return true
    },
    dispose() {
      if (geometryFrame) geometryDisposed += 1
      geometryFrame = undefined
    },
  }
  const shell = createOperationsShell({
    document,
    window: dom.window,
    assets: { emblem: '<svg></svg>' },
    adapter: createRc7Adapter({ document }),
    hostGeometry,
    onSchemeToggle(current, interaction) {
      schemeToggles.push(current)
      schemeInteractions.push(interaction)
    },
    onSchemeDragStart(current, interaction) {
      const record = { current, interaction, updates: [], commits: [], cancelled: 0 }
      schemeDrags.push(record)
      return {
        update(progress) { record.updates.push(progress) },
        finish(commit) {
          record.commits.push(commit)
          return Promise.resolve(current)
        },
        cancel() { record.cancelled += 1 },
      }
    },
    onThemeDisable: () => { disabled += 1 },
    onPreferenceChange: (...args) => preferenceUpdates.push(args),
  })
  t.after(() => shell.dispose())

  shell.update(enabled, status)
  shell.update(enabled, status)

  assert.equal(document.querySelectorAll('[data-prts-nav-rail]').length, 1)
  assert.equal(document.querySelector('[data-prts-details-toggle]'), null)
  assert.equal(document.querySelector('[data-prts-dossier-overlay]'), null)
  assert.equal(document.querySelector('[data-prts-runtime-model]'), null)
  assert.equal(geometryFrame, document.querySelector('[data-prts-region="frame"]'))
  for (const region of ['frame', 'sessions', 'operation', 'auxiliary']) {
    assert.ok(document.querySelector('[data-prts-region="' + region + '"]'))
  }
  assert.equal(document.querySelector('[data-slot="details"]').children.length, 0)
  assert.equal(document.querySelector('[data-prts-connection-label]').textContent, '已连接')
  assert.equal(document.querySelector('[data-prts-connection-indicator]').dataset.state, 'connected')

  const schemeToggle = document.querySelector('[data-prts-scheme-toggle]')
  assert.equal(schemeToggle.parentElement.hasAttribute('data-prts-nav-bottom'), true)
  assert.equal(schemeToggle.dataset.prtsSchemeCurrent, 'dark')
  schemeToggle.getBoundingClientRect = () => ({ left: 10, top: 20, width: 40, height: 60 })
  schemeToggle.click()
  assert.deepEqual(schemeToggles, ['light'])
  assert.deepEqual(schemeInteractions[0].origin, { x: 30, y: 50 })
  assert.equal('ready' in schemeInteractions[0], false)
  assert.equal(schemeToggle.hasAttribute('data-prts-scheme-press'), true)
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))

  schemeToggle.dispatchEvent(new dom.window.MouseEvent('pointerdown', { clientX: 30, clientY: 50, button: 0, bubbles: true }))
  schemeToggle.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 500, clientY: 52, buttons: 1, bubbles: true, cancelable: true }))
  schemeToggle.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 540, clientY: 52, buttons: 1, bubbles: true }))
  assert.equal(schemeDrags[0].updates.length, 0, 'moves are queued until a frame or release')
  schemeToggle.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 500, clientY: 52, button: 0, bubbles: true }))
  await new Promise(resolve => dom.window.setTimeout(resolve, 25))
  schemeToggle.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }))
  assert.equal(schemeDrags.length, 1)
  assert.equal(schemeDrags[0].current, 'light')
  assert.deepEqual(schemeDrags[0].interaction.origin, { x: 30, y: 50 })
  assert.deepEqual(schemeDrags[0].updates, [.625], 'release flushes the final coordinate and cancels the pending frame')
  assert.deepEqual(schemeDrags[0].commits, [true])
  assert.deepEqual(schemeToggles, ['light'])

  const themeDisable = document.querySelector('[data-prts-theme-disable]')
  assert.equal(themeDisable.getAttribute('aria-label'), '退出 P.R.T.S.，返回 Harness 原生界面')
  assert.equal(themeDisable.querySelector('small').textContent, '退出 P.R.T.S.')
  assert.equal(themeDisable.querySelector('b'), null)
  assert.equal(themeDisable.querySelector('[data-prts-theme-disable-icon]').tagName, 'svg')
  assert.equal(themeDisable.querySelectorAll('[data-prts-theme-disable-icon] path').length, 2)
  themeDisable.click()
  assert.equal(disabled, 1)

  const launcher = document.querySelector('[data-prts-rail-launcher]')
  const navRail = document.querySelector('[data-prts-nav-rail]')
  assert.equal(document.documentElement.dataset.prtsRailMode, 'overlay')
  assert.equal(navRail.getAttribute('aria-hidden'), 'true')
  launcher.click()
  await new Promise(resolve => dom.window.setTimeout(resolve, 24))
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  schemeToggle.click()
  assert.deepEqual(schemeToggles, ['light', 'light'])
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)

  const brand = document.querySelector('[data-prts-rail-brand]')
  brand.click()
  assert.equal(brand.getAttribute('aria-expanded'), 'true')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  assert.equal(document.querySelectorAll('[data-prts-setting-key="dossier"]').length, 0)
  assert.equal(preferenceUpdates.length, 0)
  const settingsPanel = document.querySelector('[data-prts-theme-settings]')
  assert.equal(settingsPanel.querySelector('[data-prts-setting-key="texture"]'), null)
  settingsPanel.querySelector('[data-prts-setting-key="conversationStyle"][data-prts-setting-value="native"]').click()
  assert.deepEqual(preferenceUpdates, [['conversationStyle', 'native']])
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(brand.getAttribute('aria-expanded'), 'false')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)
  launcher.click()
  await new Promise(resolve => dom.window.setTimeout(resolve, 24))
  brand.click()
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  settingsPanel.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  assert.equal(brand.getAttribute('aria-expanded'), 'false')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)

  launcher.click()
  await new Promise(resolve => dom.window.setTimeout(resolve, 24))
  document.querySelector('[data-prts-region="operation"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)

  // Only crossing 1180px changes navigation. A resize within a mode must
  // leave an open overlay alone, including during drag-resizing.
  const setWidth = width => {
    const previous = mediaQueries.map(query => query.matches)
    Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: width })
    dom.window.dispatchEvent(new dom.window.Event('resize'))
    mediaQueries.forEach((query, index) => { if (query.matches !== previous[index]) query.dispatch() })
  }
  launcher.click()
  setWidth(1179)
  assert.equal(document.documentElement.dataset.prtsRailMode, 'overlay')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  setWidth(1180)
  assert.equal(document.documentElement.dataset.prtsRailMode, 'docked')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)
  assert.equal(navRail.hasAttribute('aria-hidden'), false)

  shell.update({ ...enabled, railDefaultHidden: true }, status)
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-default-hidden'), true)
  assert.equal(document.documentElement.dataset.prtsRailMode, 'overlay')
  assert.equal(navRail.getAttribute('aria-hidden'), 'true')
  assert.equal(launcher.getAttribute('aria-expanded'), 'false')

  launcher.click()
  await new Promise(resolve => dom.window.setTimeout(resolve, 24))
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), true)
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 1000 })
  for (const query of mediaQueries) query.dispatch()
  assert.equal(document.documentElement.dataset.prtsRailMode, 'overlay')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)

  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 1440 })
  for (const query of mediaQueries) query.dispatch()
  assert.equal(document.documentElement.dataset.prtsRailMode, 'overlay')
  assert.equal(navRail.getAttribute('aria-hidden'), 'true')
  shell.update(enabled, status)
  assert.equal(document.documentElement.dataset.prtsRailMode, 'docked')
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-default-hidden'), false)

  shell.dispose()
  assert.equal(document.querySelector('[data-prts-shell]'), null)
  assert.equal(document.querySelector('[data-prts-region]'), null)
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-mode'), false)
  assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'), false)
  assert.equal(geometryDisposed, 1)
})

test('mounts against the 0.1.5 main/rightbar shell and preserves the current composer', t => {
  const dom = new JSDOM(currentFixture, { url: 'http://localhost/session/current', pretendToBeVisual: true })
  dom.window.matchMedia = query => ({
    media: query,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })
  const document = dom.window.document
  const rightbar = document.querySelector('[data-slot="rightbar"]').parentElement
  rightbar.dataset.prtsRegion = 'host-owned'
  const shell = createOperationsShell({
    document,
    window: dom.window,
    adapter: createRc7Adapter({ document }),
  })
  t.after(() => shell.dispose())

  assert.equal(shell.update(enabled, status), true)
  assert.ok(document.querySelector('[data-prts-shell]'))
  assert.ok(document.querySelector('[data-prts-region="operation"] [data-slot="main"]'))
  assert.equal(document.querySelector('[data-composer-input]').textContent, 'Ready')
  assert.equal(rightbar.dataset.prtsRegion, 'auxiliary')

  shell.dispose()
  assert.equal(rightbar.dataset.prtsRegion, 'host-owned')
})

test('requires a held downward swipe on coarse phones while preserving keyboard activation', async t => {
  const dom = new JSDOM(fixture, { url: 'http://localhost/session/op-06', pretendToBeVisual: true })
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 390 })
  dom.window.matchMedia = query => ({
    media: query,
    matches: query.includes('pointer: coarse') || query.includes('hover: none'),
    addEventListener() {},
    removeEventListener() {},
  })
  const document = dom.window.document
  const shell = createOperationsShell({
    document,
    window: dom.window,
    adapter: createRc7Adapter({ document }),
  })
  t.after(() => shell.dispose())
  shell.update(enabled, status)

  const root = document.documentElement
  const launcher = document.querySelector('[data-prts-rail-launcher]')
  const pointer = (type, { x = 4, y = 300, detail = 0 } = {}) => {
    const event = new dom.window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: x,
      clientY: y,
      detail,
    })
    Object.defineProperty(event, 'pointerId', { value: 7 })
    Object.defineProperty(event, 'pointerType', { value: 'touch' })
    return event
  }

  assert.equal(launcher.getAttribute('aria-label'), '打开 P.R.T.S. 导航（触摸时长按并下滑）')
  launcher.dispatchEvent(pointer('click', { detail: 1 }))
  assert.equal(root.hasAttribute('data-prts-rail-open'), false, 'a coarse pointer tap is ignored')

  launcher.dispatchEvent(pointer('pointerdown'))
  launcher.dispatchEvent(pointer('pointercancel'))
  const mouseDown = new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 })
  Object.defineProperty(mouseDown, 'pointerType', { value: 'mouse' })
  launcher.dispatchEvent(mouseDown)
  launcher.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }))
  assert.equal(root.hasAttribute('data-prts-rail-open'), true, 'cancelled touch does not block a subsequent mouse click')
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  launcher.dispatchEvent(pointer('pointerdown'))
  launcher.dispatchEvent(pointer('pointermove', { y: 309 }))
  assert.equal(launcher.hasAttribute('data-prts-rail-gesture-active'), false, 'movement before the hold threshold cancels recognition')

  launcher.dispatchEvent(pointer('pointerdown'))
  await new Promise(resolve => dom.window.setTimeout(resolve, 360))
  assert.equal(launcher.hasAttribute('data-prts-rail-gesture-active'), true)
  launcher.dispatchEvent(pointer('pointermove', { y: 332 }))
  assert.equal(launcher.hasAttribute('data-prts-rail-gesture-ready'), true)
  launcher.dispatchEvent(pointer('pointerup', { y: 332 }))
  assert.equal(root.hasAttribute('data-prts-rail-open'), true)
  launcher.dispatchEvent(pointer('click', { detail: 1 }))
  assert.equal(root.hasAttribute('data-prts-rail-open'), true, 'touch compatibility click must not close the rail')
  assert.equal(launcher.hasAttribute('data-prts-rail-gesture-active'), false)

  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(root.hasAttribute('data-prts-rail-open'), false)
  launcher.dispatchEvent(pointer('click'))
  assert.equal(root.hasAttribute('data-prts-rail-open'), true, 'keyboard-generated click remains available')
})

test('leaves foreign details content and host sidebar geometry under host control', async t => {
  const dom = new JSDOM(fixture, { url: 'http://localhost/', pretendToBeVisual: true })
  dom.window.matchMedia = () => ({ addEventListener() {}, removeEventListener() {} })
  const document = dom.window.document
  const detailsSlot = document.querySelector('[data-slot="details"]')
  const detailsRegion = detailsSlot.parentElement
  const frame = document.querySelector('[data-slot="root"] > :first-child')
  const foreignPanel = document.createElement('section')
  foreignPanel.dataset.plugin = 'foreign-details-plugin'
  foreignPanel.textContent = 'Foreign plugin panel'
  detailsSlot.appendChild(foreignPanel)
  const originalColumns = frame.style.gridTemplateColumns
  const originalWidth = detailsRegion.style.width
  const shell = createOperationsShell({
    document,
    window: dom.window,
    adapter: createRc7Adapter({ document }),
  })
  t.after(() => shell.dispose())

  shell.update(enabled, status)
  assert.equal(detailsSlot.firstElementChild, foreignPanel)
  assert.equal(frame.style.gridTemplateColumns, originalColumns)
  assert.equal(detailsRegion.style.width, originalWidth)
  assert.equal(document.querySelector('[data-prts-dossier-overlay]'), null)

  frame.style.gridTemplateColumns = '280px minmax(0px, 1fr) 320px'
  detailsRegion.style.width = '320px'
  await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  assert.equal(frame.style.gridTemplateColumns, '280px minmax(0px, 1fr) 320px')
  assert.equal(detailsRegion.style.width, '320px')
  assert.equal(detailsSlot.firstElementChild, foreignPanel)
})

for (const width of [520,640,641]) test('mouse and keyboard open narrow navigation on touch-capable hardware at '+width, t => {
 const dom=new JSDOM(fixture,{url:'http://localhost/',pretendToBeVisual:true})
 t.after(()=>dom.window.close())
 Object.defineProperty(dom.window,'innerWidth',{value:width,configurable:true})
 Object.defineProperty(dom.window.navigator,'maxTouchPoints',{value:10})
 dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 const document=dom.window.document
 const shell=createOperationsShell({document,window:dom.window,adapter:createRc7Adapter({document})})
 t.after(()=>shell.dispose())
 shell.update(enabled,status)
 const launcher=document.querySelector('[data-prts-rail-launcher]')
 const down=new dom.window.MouseEvent('pointerdown',{bubbles:true,button:0})
 Object.defineProperty(down,'pointerType',{value:'mouse'})
 launcher.dispatchEvent(down)
 launcher.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,detail:1}))
 assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'),true)
 document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
 launcher.click()
 assert.equal(document.documentElement.hasAttribute('data-prts-rail-open'),true)
})

test('global page material follows slot changes without scanning the transcript on draft edits', async t => {
  const { window } = new JSDOM(currentFixture, { url: 'http://localhost/', pretendToBeVisual: true })
  const { document } = window
  const shell = createOperationsShell({ document, window, adapter: createRc7Adapter({ document }) })
  t.after(() => { shell.dispose(); window.close() })
  shell.update(enabled, status)
  const region = document.querySelector('[data-prts-region="operation"]')
  const slot = region.querySelector('[data-slot="main.conversation"]')
  const input = region.querySelector('[data-composer-input]')
  const isPage = () => region.hasAttribute('data-prts-global-page')
  assert.equal(isPage(), false)
  const queries = t.mock.method(region, 'querySelector')
  input.innerHTML = '<p><span>ni</span></p>'
  await Promise.resolve()
  assert.equal(queries.mock.callCount(), 0)
  slot.setAttribute('data-slot', 'other')
  await Promise.resolve()
  assert.equal(isPage(), true)
  slot.setAttribute('data-slot', 'conversation')
  await Promise.resolve()
  assert.equal(isPage(), false)
  slot.parentElement.setAttribute('data-global-panel', '')
  await Promise.resolve()
  assert.equal(isPage(), true)
  shell.dispose()
  assert.equal(isPage(), false)
})

test('native panel selection takes precedence over stale slots and releases subscriptions', async t => {
  const { window } = new JSDOM(currentFixture, { url: 'http://localhost/', pretendToBeVisual: true })
  const { document } = window
  let activePanelId = 'tasks'
  const listeners = new Set()
  const panelInfo = {
    getSnapshot: () => ({ activePanelId }),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const shell = createOperationsShell({ document, window, adapter: createRc7Adapter({ document }), panelInfo })
  t.after(() => { shell.dispose(); window.close() })
  shell.update(enabled, status)
  const region = document.querySelector('[data-prts-region="operation"]')
  const isPage = () => region.hasAttribute('data-prts-global-page')
  assert.equal(isPage(), true)
  assert.equal(listeners.size, 1)
  const writes = t.mock.method(region, 'toggleAttribute')
  const queries = t.mock.method(region, 'querySelector')
  for (const id of ['tasks', 'settings', null, null]) {
    activePanelId = id
    for (const listener of listeners) listener()
    assert.equal(isPage(), id !== null)
  }
  region.setAttribute('data-global-panel', '')
  region.append(document.createElement('section'))
  await Promise.resolve()
  assert.equal(isPage(), false)
  assert.equal(writes.mock.callCount(), 1)
  assert.equal(queries.mock.callCount(), 0)
  shell.dispose()
  assert.equal(listeners.size, 0)
  activePanelId = 'tasks'
  shell.update(enabled, status)
  assert.equal(listeners.size, 1)
  assert.equal(isPage(), true)
  shell.dispose()
  assert.equal(isPage(), false)
  assert.equal(listeners.size, 0)
})

test('a visible row keeps the conversation active until hidden or removed, including mixed draft updates', async t => {
  const { window } = new JSDOM(currentFixture, { url: 'http://localhost/', pretendToBeVisual: true })
  const { document } = window
  const shell = createOperationsShell({ document, window, adapter: createRc7Adapter({ document }) })
  t.after(() => { shell.dispose(); window.close() })
  shell.update(enabled, status)
  const region = document.querySelector('[data-prts-region="operation"]')
  const row = region.querySelector('[data-chat-flow-kind]')
  const seat = region.querySelector('[data-composer-seat]')
  seat.dataset.conversationRegion = 'composer'
  const state = () => document.documentElement.dataset.prtsConversationState
  const queries = t.mock.method(region, 'querySelector')
  seat.append(document.createElement('span'))
  row.append(document.createElement('div'))
  await Promise.resolve()
  assert.equal(state(), 'active')
  assert.equal(queries.mock.callCount(), 0)
  seat.append(document.createElement('span'))
  row.hidden = true
  await Promise.resolve()
  assert.equal(state(), 'idle')
  const before = queries.mock.callCount()
  seat.append(document.createElement('span'))
  await Promise.resolve()
  assert.equal(queries.mock.callCount(), before)
  row.hidden = false
  await Promise.resolve()
  assert.equal(state(), 'active')
  row.remove()
  await Promise.resolve()
  assert.equal(state(), 'idle')
})
