import { signalEye } from './signal-eye.js'

const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const LAST_SIGNAL = 'dsh.ui.prts.lastSignal'
const SIGNAL_DURATION_MS = 9000
const FULL_ACCESS = 'danger-full-access'

function renderEye(document) {
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.prtsConversationSignal = 'gaze'
  layer.style.setProperty('--prts-signal-duration', SIGNAL_DURATION_MS + 'ms')
  const frame = document.createElement('div')
  frame.setAttribute('data-prts-signal-frame', '')
  frame.innerHTML = signalEye
  const local = document.createElement('div')
  local.setAttribute('data-prts-signal-local', '')
  // Vary the damaged text independently of the timing of the eye movements.
  local.style.setProperty('--prts-signal-column', (20 + Math.random() * 54) + '%')
  layer.append(frame, local)
  return layer
}

// The sticky composer shares the transcript's scrollport. Follow its top
// edge without moving the eye when a draft grows or the keyboard opens.
function trackInterferenceBounds(window, main, layer) {
  const scroll = main.querySelector('[data-conversation-scroll]') ?? main
  const seat = scroll.querySelector(':scope > [data-composer-seat]') ?? main.querySelector('[data-composer-seat]')
  function measure() {
    const bounds = layer.getBoundingClientRect()
    const body = scroll.getBoundingClientRect()
    const composer = seat?.getBoundingClientRect()
    const bottom = composer?.height ? Math.min(body.bottom, composer.top) : body.bottom
    const inset = [body.top - bounds.top, bounds.right - body.right, bounds.bottom - bottom, body.left - bounds.left]
    layer.style.setProperty('--prts-signal-inset', inset.map(px => Math.max(0, px) + 'px').join(' '))
    layer.style.setProperty('--prts-signal-top', Math.max(0, inset[0]) + 'px')
  }
  measure()
  if (!window.ResizeObserver) return
  const resize = new window.ResizeObserver(measure)
  resize.observe(layer)
  resize.observe(scroll)
  if (seat) resize.observe(seat, { box: 'border-box' })
  return resize
}

export function createConversationSignal({ document, window, getSessionStatus, getSessions, random = Math.random }) {
  const attempted = new Set()
  let preferences, operation, main, sessionId, status, sessions, permission
  let observer, interferenceBounds, motion, stopStatus, stopList, stopPermission, retry, timer, layer
  let lastShown = 0

  function cancel() {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    interferenceBounds?.disconnect()
    interferenceBounds = undefined
    layer?.remove()
    layer = undefined
  }

  function coolingDown() {
    // Share the interval across tabs without synchronizing session identifiers.
    try { lastShown = Math.max(lastShown, Number(window.localStorage.getItem(LAST_SIGNAL)) || 0) } catch {}
    const elapsed = Date.now() - lastShown
    return lastShown > 0 && elapsed >= 0 && elapsed < preferences.signalCooldown * 60_000
  }

  function canDisplay(state) {
    return main?.isConnected && main.dataset.conversationSession === sessionId
      && !document.hidden && !motion?.matches && !state?.pendingInteraction
      && (preferences.signalMode === 'all' || permission?.getSnapshot()?.currentValue === FULL_ACCESS)
  }

  function show() {
    timer = undefined
    const state = status?.getSnapshot().get(sessionId)
    if (!canDisplay(state) || state?.running !== true || coolingDown()
      || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden], [aria-hidden="true"])')) return
    layer = renderEye(document)
    operation.append(layer)
    interferenceBounds = trackInterferenceBounds(window, main, layer)
    lastShown = Date.now()
    try { window.localStorage.setItem(LAST_SIGNAL, String(lastShown)) } catch {}
    timer = window.setTimeout(cancel, SIGNAL_DURATION_MS)
  }

  function reconcile() {
    const states = status?.getSnapshot()
    for (const id of attempted) if (!states?.get(id)?.running) attempted.delete(id)
    const state = states?.get(sessionId)
    if (!canDisplay(state)) {
      if (timer !== undefined || layer) cancel()
      return
    }
    // Finishing a reply may cancel the delay, but let an eye already on
    // screen close naturally. A new turn always takes over its own timer.
    if (state?.running !== true) {
      if (!layer && timer !== undefined) cancel()
      return
    }
    if (layer && !attempted.has(sessionId)) cancel()
    if (attempted.has(sessionId) || coolingDown()) return
    attempted.add(sessionId)
    // At 100% even short runs should get a chance to show the scene.
    if (preferences.signalFrequency === 100) timer = window.setTimeout(show, 1000)
    else if (random() < preferences.signalFrequency / 100) timer = window.setTimeout(show, 30_000 + random() * 60_000)
  }

  function bindPermission() {
    const next = preferences.signalMode === 'full' && sessionId
      ? sessions?.binding?.(sessionId)?.session?.projections?.faceOf('permissions') : undefined
    if (permission !== next) {
      stopPermission?.()
      permission = next
      stopPermission = next?.subscribe(reconcile)
    }
    reconcile()
  }

  function bindConversation() {
    const next = operation.querySelector(MAIN)
    const id = next?.dataset.conversationSession
    if (main === next && id === sessionId) return
    cancel()
    main = next
    sessionId = id
    observer.disconnect()
    // Once mounted, watch only the path to the main conversation. Streaming
    // markdown and embedded views need no subtree scans.
    if (main) {
      observer.observe(main, { attributeFilter: ['data-conversation-session', 'data-conversation-variant'] })
      for (let node = main.parentElement; node; node = node.parentElement) {
        observer.observe(node, { childList: true })
        if (node === operation) break
      }
    } else {
      observer.observe(operation, { childList: true, subtree: true, attributeFilter: ['data-conversation-session', 'data-conversation-variant'] })
    }
    bindPermission()
  }

  function connect() {
    const source = getSessionStatus()
    const controller = getSessions()
    if (!source || !controller) {
      retry = window.setTimeout(connect, 1000)
      return
    }
    status = source
    sessions = controller
    stopStatus = status.subscribe(reconcile)
    stopList = sessions.list.subscribe(bindPermission)
    bindPermission()
  }

  function dispose() {
    if (!operation) return
    cancel()
    window.clearTimeout(retry)
    stopPermission?.()
    stopStatus?.()
    stopList?.()
    observer.disconnect()
    motion?.removeEventListener?.('change', reconcile)
    document.removeEventListener('visibilitychange', reconcile)
    operation = main = sessionId = status = sessions = permission = undefined
    stopPermission = stopStatus = stopList = undefined
    attempted.clear()
  }

  function update(next) {
    preferences = next
    const root = document.querySelector('[data-prts-region="operation"]')
    if (!root || next.signalMode === 'off' || next.motion === 'reduced' || !window.MutationObserver) return dispose()
    if (operation === root) return bindPermission()
    dispose()
    operation = root
    motion = window.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)')
    motion?.addEventListener?.('change', reconcile)
    document.addEventListener('visibilitychange', reconcile)
    observer = new window.MutationObserver(bindConversation)
    bindConversation()
    connect()
  }

  return { update, dispose }
}
