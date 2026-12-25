import { LINES, DISCONNECT, renderCaption } from './signal-lines.js'
import { isMotionReduced, MOTION_QUERY, themeMotionReduced } from './motion.js'
import { planEyeMotion, applyEyeMotion } from './eye-performance.js'
import { signalEye } from './signal-eye.js'
import { animateDrift } from './signal-corruption.js'
import { signalFilters } from './signal-glitch.js'

const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const LAST_SIGNAL = 'dsh.ui.prts.lastSignal'
const LAST_LINE = 'dsh.ui.prts.lastSignalLine'
const START_DELAY_MS = 500
const START_WINDOW_MS = 1000
const MINUTE_MS = 60_000
const SIGNAL_DURATION_MS = 9000
const EYE_CONTACT_MS = SIGNAL_DURATION_MS / 2
const DROP_DURATION_MS = 1000
const DISCONNECT_AT_MS = 6930
const FULL_ACCESS = 'danger-full-access'
const ACCESS_DELAY_MS = 250
const SUPPRESS_SIGNAL = '(max-width: 640px), (pointer: coarse) and (max-height: 640px), (forced-colors: active)'

// Keep the original odds: 80% below, 10% down each side.
function captionSide() {
  const roll = Math.random()
  return roll < .8 ? 0 : roll < .9 ? -1 : 1
}

function chooseDropTime(roll) {
  // One in five losses interrupts the search. Once decoding has begun,
  // let the last glyph resolve (by 5.33s) and remain readable for 500ms.
  if (roll < .2) return 2500 + Math.floor((EYE_CONTACT_MS - 2500) * roll / .2)
  return 5850 + Math.round((7500 - 5850) * (roll - .2) / .8)
}

function chooseScene(previous, random) {
  if (!previous) return { line: LINES[0] }
  // One draw for mutually exclusive scenes. The relay takes 8% from
  // natural closes without changing either kind of disconnect.
  const roll = random()
  if (roll < .02 && previous !== DISCONNECT.text) return { line: DISCONNECT }
  const pool = LINES.filter(line => line.text !== previous)
  const line = pool[Math.floor(random() * pool.length)]
  const dropAt = roll >= .02 && roll < .37 ? chooseDropTime(random()) : undefined
  return { line, dropAt, relay: roll >= .37 && roll < .45 }
}

function renderEye(document, { line, dropAt, relay }, remember) {
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.prtsConversationSignal = 'gaze'
  layer.dataset.prtsExpression = line.mood
  layer.style.setProperty('--prts-signal-duration', SIGNAL_DURATION_MS + 'ms')
  const frame = document.createElement('div')
  frame.setAttribute('data-prts-signal-frame', '')
  if (relay) layer.setAttribute('data-prts-signal-relay', '')
  frame.innerHTML = signalEye(relay, dropAt !== undefined || line === DISCONNECT)
  const scan = document.createElement('div')
  scan.setAttribute('data-prts-signal-scan', '')
  frame.append(scan)
  const local = document.createElement('div')
  local.setAttribute('data-prts-signal-local', '')
  local.append(frame)
  // Vary the damaged text independently of the timing of the eye movements.
  local.style.setProperty('--prts-signal-column', (20 + Math.random() * 54) + '%')
  if (dropAt === undefined || dropAt >= EYE_CONTACT_MS) {
    const caption = renderCaption(document, line)
    // Only remember lines that actually reach eye contact.
    caption.addEventListener('animationstart', () => remember(line.text), { once: true })
    local.append(caption)
  }
  if (line === DISCONNECT) {
    layer.setAttribute('data-prts-signal-disconnect', '')
    layer.style.setProperty('--prts-drop-at', DISCONNECT_AT_MS + 'ms')
  }
  if (dropAt !== undefined) {
    layer.setAttribute('data-prts-signal-drop', '')
    layer.style.setProperty('--prts-drop-at', dropAt + 'ms')
    layer.style.setProperty('--prts-drop-duration', DROP_DURATION_MS + 'ms')
  }
  const screen = document.createElement('div')
  screen.setAttribute('data-prts-signal-screen', '')
  layer.append(local, screen)
  return layer
}

// Both interruptions reuse the opening and recognition poses. Only
// retime the gaze, leaving the caption and interference on cue.
function holdGaze(layer, { dropAt, relay }) {
  const eye = layer.querySelector('[data-prts-signal-eye]')
  const canRetime = layer.ownerDocument.defaultView.CSS?.supports('animation-timing-function', 'linear(0, 1)')
  if (relay && !canRetime) return
  for (const animation of eye.getAnimations?.({ subtree: true }) ?? []) {
    if (!relay && dropAt < EYE_CONTACT_MS && animation.animationName?.startsWith('prts-eye-')) {
      // Hold the last received search pose through the brief reconnection,
      // letting the delayed scan lines expire as signal loss takes over.
      const { delay, duration } = animation.effect.getTiming()
      animation.effect.updateTiming({ iterations: (dropAt - delay) / duration })
      continue
    }
    // During a late loss the reflected light stalls on the first missing
    // rows. The remaining iris holds its last reading a little later.
    if (!relay && /^prts-eye-(glint|glow|focus|diamond|window|depth|visitor|adjust|film|ripple)$/.test(animation.animationName)) {
      const { delay, duration, iterations } = animation.effect.getTiming()
      const stop = /glint|glow|window|depth|visitor/.test(animation.animationName) ? .38 : .59
      animation.effect.updateTiming({ iterations: Math.min(iterations, (dropAt + stop * DROP_DURATION_MS - delay) / duration) })
      continue
    }
    if (!/^prts-eye-(open|lower|shade|lash|highlight|lashes|crease|corner|fold|wet|contour|sheen|bristles|flicks|moisture)$/.test(animation.animationName)) continue
    if (relay) {
      // Hold through the signal interruption (6.36s), then smile and catch up
      // during the still pose before the usual closing blink.
      animation.effect.updateTiming({ easing: 'linear(0, .64 64% 71%, .72 78%, .80667 80.667%, 1)' })
      continue
    }
    animation.effect.updateTiming(canRetime
      ? { easing: 'linear(0, .64 64%, .645 67%, .66 70%, .665 73% 75%, .64 79%, .62 83%, .59 88% 100%)' }
      : { iterations: .64 })
  }
}

function placeCaption(caption, frame, side) {
  const area = caption.parentElement
  const layer = area.parentElement
  const width = area.clientWidth
  const height = area.clientHeight
  const x = frame.offsetLeft
  const pad = 16

  // Measure vertical columns at the normal eye size, even if a previous
  // resize forced the horizontal fallback.
  if (side) {
    layer.style.removeProperty('--prts-caption-space')
    caption.setAttribute('data-prts-caption-vertical', '')
    const gap = frame.offsetWidth * .38 + pad
    const room = side < 0 ? x : width - x
    if (gap + caption.offsetWidth + pad <= room && caption.offsetHeight + 2 * pad <= height) {
      const y = frame.offsetTop
      caption.style.left = (side < 0 ? x - gap - caption.offsetWidth : x + gap) + 'px'
      caption.style.top = Math.max(pad, Math.min(y - caption.offsetHeight / 2, height - pad - caption.offsetHeight)) + 'px'
      return
    }
    caption.removeAttribute('data-prts-caption-vertical')
  }
  caption.style.left = x + 'px'
  caption.style.removeProperty('top')
  layer.style.setProperty('--prts-caption-space', Math.max(0, height - caption.offsetHeight - pad) + 'px')
}

// Reserve space above the sticky composer for the complete decoded line.
function trackGazeBounds(window, main, layer) {
  const scroll = main.querySelector('[data-conversation-scroll]') ?? main
  const seat = scroll.querySelector(':scope > [data-composer-seat]') ?? main.querySelector('[data-composer-seat]')
  const caption = layer.querySelector('[data-prts-signal-caption]')
  const frame = layer.querySelector('[data-prts-signal-frame]')
  const screen = layer.querySelector('[data-prts-signal-screen]')
  // Pick once per scene, independently of the probability and line draws.
  const side = caption && captionSide()
  function measure() {
    const bounds = layer.getBoundingClientRect()
    const body = scroll.getBoundingClientRect()
    const composer = seat?.getBoundingClientRect()
    const bottom = composer?.height ? Math.min(body.bottom, composer.top) : body.bottom
    const inset = [body.top - bounds.top, bounds.right - body.right, bounds.bottom - bottom, body.left - bounds.left]
    layer.style.setProperty('--prts-signal-inset', inset.map(px => Math.max(0, px) + 'px').join(' '))
    layer.style.setProperty('--prts-signal-top', Math.max(0, inset[0]) + 'px')
    if (caption) placeCaption(caption, frame, side)
    // Centre the mask on the resting pupil in transcript coordinates.
    const eye = frame.getBoundingClientRect()
    const surface = screen.getBoundingClientRect()
    const unit = eye.width / 640
    screen.style.setProperty('--prts-iris-area',
      `ellipse ${174 * unit}px ${132 * unit}px at ${eye.left - surface.left + 296 * unit}px ${eye.top - surface.top + 139 * unit}px`)
  }
  measure()
  if (!window.ResizeObserver) return
  const resize = new window.ResizeObserver(measure)
  resize.observe(layer)
  resize.observe(scroll)
  if (caption) resize.observe(caption)
  if (seat) resize.observe(seat, { box: 'border-box' })
  return resize
}

// Only the full access effect and its settings preview use the top layer.
function showPermissionScreen(node) {
  node.setAttribute('data-prts-signal-screen', '')
  node.setAttribute('aria-hidden', 'true')
  if (!node.showPopover) return
  node.setAttribute('popover', 'manual')
  try { node.showPopover() } catch { node.removeAttribute('popover') }
}

// Share the optical effects with the eye without starting a scene or
// touching its per-turn draw, cooldown, or last spoken line.
export function playPermissionSignal(target, scope = 'settings', light = false) {
  const document = target.ownerDocument
  const window = document.defaultView
  if (document.hidden || themeMotionReduced(window) || window.matchMedia?.(SUPPRESS_SIGNAL)?.matches) return
  const duration = light ? 220 : scope === 'conversation' ? 2350 : 420
  const prefix = 'prts-access-' + scope
  let layer = document.createElement('div')
  layer.dataset.prtsPermissionSignal = scope
  if (light) layer.dataset.prtsPermissionLight = ''
  layer.innerHTML = '<svg width="0" height="0" focusable="false"><defs>' + signalFilters(prefix, layer, light)
    + '</defs></svg><div></div>'
  target.append(layer)
  showPermissionScreen(layer)
  const timer = window.setTimeout(stop, duration)
  function stop() {
    if (!layer) return
    window.clearTimeout(timer)
    layer.remove()
    layer = undefined
  }
  return stop
}

export function createConversationSignal({ document, window, getSessionStatus, getSessions, random = Math.random }) {
  const runs = new Map()
  let preferences, operation, main, sessionId, status, sessions, permission
  const motionMedia = window.matchMedia?.(MOTION_QUERY)
  let observer, gazeBounds, suppressed, stopStatus, stopList, stopPermission, retry, timer, layer
  let lastShown = 0
  let lastLine
  let stopBurst, turnSource, stopTurns

  function rememberLine(line) {
    lastLine = line
    try { window.localStorage.setItem(LAST_LINE, line) } catch {}
  }

  function cancel() {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    gazeBounds?.disconnect()
    gazeBounds = undefined
    layer?.remove()
    layer = undefined
  }

  function cooldownEnd() {
    if (!preferences.signalCooldown) return 0
    // Share the interval across tabs without synchronizing session identifiers.
    try { lastShown = Math.max(lastShown, Number(window.localStorage.getItem(LAST_SIGNAL)) || 0) } catch {}
    return lastShown > 0 && lastShown <= Date.now() ? lastShown + preferences.signalCooldown * MINUTE_MS : 0
  }

  function activeConversation() {
    return main?.isConnected && main.dataset.conversationSession === sessionId
      && !document.hidden && !suppressed?.matches && !isMotionReduced(preferences.motion, motionMedia)
  }

  function canDisplay(state) {
    return preferences.signalMode !== 'off' && activeConversation() && !state?.pendingInteraction
      && (preferences.signalMode === 'all' || permission?.getSnapshot()?.currentValue === FULL_ACCESS)
  }

  function selected() {
    return preferences.signalFrequency === 100 || random() < preferences.signalFrequency / 100
  }

  function show(run, repeat = false) {
    timer = undefined
    if (runs.get(sessionId) !== run || run.ended) return
    if (!repeat && window.performance.now() - run.startedAt >= START_WINDOW_MS) return reconcile()
    const state = status?.getSnapshot().get(sessionId)
    if (!canDisplay(state) || state?.running !== true || cooldownEnd() > Date.now()
      || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden], [aria-hidden="true"])')) return reconcile()
    try { lastLine = window.localStorage.getItem(LAST_LINE) ?? lastLine } catch {}
    const scene = chooseScene(lastLine, random)
    layer = renderEye(document, scene, rememberLine)
    operation.append(layer)
    if (scene.relay || scene.dropAt !== undefined) holdGaze(layer, scene)
    gazeBounds = trackGazeBounds(window, main, layer)
    lastShown = Date.now()
    try { window.localStorage.setItem(LAST_SIGNAL, String(lastShown)) } catch {}
    run.repeat = nextAppearance(lastShown)
    const eye = layer.querySelector('[data-prts-signal-eye]')
    const beats = eye?.getAnimations && applyEyeMotion(eye, planEyeMotion({ first: !lastLine, ...scene }))
    const lossAt = scene.line === DISCONNECT ? DISCONNECT_AT_MS : scene.dropAt ?? SIGNAL_DURATION_MS
    animateDrift(layer.querySelector('[data-prts-eye-drift]'), SIGNAL_DURATION_MS,
      lossAt, scene.relay, beats, scene.line === DISCONNECT ? 360 : DROP_DURATION_MS)
    timer = window.setTimeout(() => {
      cancel()
      reconcile()
    }, scene.dropAt === undefined ? SIGNAL_DURATION_MS : scene.dropAt + DROP_DURATION_MS)
  }

  function nextAppearance(now) {
    const { signalMeanMinutes: mean, signalCooldown: cooldown } = preferences
    if (!mean) return
    // Inverse CDF of an exponential wait. One draw per arrival, no polling.
    const wait = Math.max(1, Math.round(-Math.log1p(-random()) * mean * MINUTE_MS))
    const after = cooldownEnd()
    return { mean, cooldown, after, due: Math.max(now, after) + wait }
  }

  function scheduleRepeat(run) {
    const now = Date.now()
    const plan = run.repeat
    // Keep a future arrival through ordinary updates and short absences.
    // A missed arrival, a new shared cooldown or changed settings starts a fresh wait.
    if (plan && plan.mean === preferences.signalMeanMinutes && plan.cooldown === preferences.signalCooldown
      && plan.after === cooldownEnd() && (timer !== undefined || plan.due > now)) {
      if (timer !== undefined) return
    } else {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
      run.repeat = nextAppearance(now)
    }
    if (!run.repeat) return
    timer = window.setTimeout(() => {
      const { after } = run.repeat
      run.repeat = timer = undefined
      if (after !== cooldownEnd()) return reconcile()
      show(run, true)
    }, run.repeat.due - now)
  }

  // The status transition can precede the live turn event or the main view.
  // Keep it as a fallback, but never replay a running catalog baseline.
  function trackRuns(initial) {
    const states = status.getSnapshot()
    const startedAt = window.performance.now()
    for (const id of runs.keys()) if (!states.get(id)?.running) runs.delete(id)
    for (const [id, state] of states) {
      if (state.running && !runs.has(id)) runs.set(id, { startedAt, attempted: initial, initial })
    }
  }

  function reconcile() {
    if (!preferences.permissionSignal || !activeConversation()) stopBurst?.()
    const state = status?.getSnapshot().get(sessionId)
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
    const run = runs.get(sessionId)
    if (!run || run.ended) return
    if (!run.attempted) {
      if (layer) cancel()
      const elapsed = window.performance.now() - run.startedAt
      if (elapsed >= START_WINDOW_MS) run.attempted = true
      else if (cooldownEnd() <= Date.now()) {
        run.attempted = true
        if (run.repeat) {
          cancel()
          run.repeat = undefined
        }
        if (selected()) {
          timer = window.setTimeout(() => show(run), Math.max(0, START_DELAY_MS - elapsed))
          return
        }
      }
    }
    // An opening miss or a turn that began during cooldown still participates.
    if (!layer && (timer === undefined || run.repeat)) scheduleRepeat(run)
  }

  // The DSH driver can close one turn and start another without going idle.
  // Read only live deltas from the current view, never its history or chunks.
  function onTurnChange() {
    const change = turnSource.getSnapshot().change
    if (change?.kind !== 'append') return
    for (const { event } of change.entries) {
      if (event.type !== 'turn/start' && event.type !== 'turn/end') continue
      const turn = event.data.turn
      const run = runs.get(sessionId)
      if (!run || !Number.isSafeInteger(turn) || (run.turn !== undefined && turn < run.turn)) continue
      if (event.type === 'turn/end') {
        run.turn = turn
        run.ended = true
        run.repeat = undefined
        if (!layer) cancel()
      } else if (run.turn === undefined && !run.initial) {
        // This start already owns the status timer (or its probability miss).
        run.turn = turn
      } else if (turn !== run.turn) {
        cancel()
        runs.set(sessionId, { startedAt: window.performance.now(), turn })
        reconcile()
      }
    }
  }

  function bindSession() {
    const binding = sessionId && sessions?.binding?.(sessionId)
    const source = preferences.signalMode !== 'off' ? binding?.eventSource : undefined
    if (turnSource !== source) {
      stopTurns?.()
      turnSource = source
      stopTurns = source?.subscribe(onTurnChange)
    }
    const next = preferences.permissionSignal || preferences.signalMode === 'full'
      ? binding?.session?.projections?.faceOf('permissions') : undefined
    if (permission !== next) {
      stopBurst?.()
      stopPermission?.()
      permission = next
      // A newly mounted session may already have full access. Seed its
      // baseline silently, then react only to confirmed transitions.
      let previous = next?.getSnapshot()?.currentValue
      stopPermission = next?.subscribe(() => {
        const current = next.getSnapshot()?.currentValue
        const entered = previous && previous !== FULL_ACCESS && current === FULL_ACCESS
        previous = current
        if (current !== FULL_ACCESS) stopBurst?.()
        if (entered && preferences.permissionSignal && activeConversation()) {
          stopBurst?.()
          // Wait for the confirmation UI to settle. The same cancellation
          // path covers the delay and the visible effect.
          const delay = window.setTimeout(() => {
            if (preferences.permissionSignal && activeConversation() && next.getSnapshot()?.currentValue === FULL_ACCESS) {
              stopBurst = playPermissionSignal(document.body, 'conversation', preferences.permissionSignalLight)
            }
          }, ACCESS_DELAY_MS)
          stopBurst = () => window.clearTimeout(delay)
        }
        reconcile()
      })
    }
    reconcile()
  }

  function bindConversation() {
    const next = operation.querySelector(MAIN)
    const id = next?.dataset.conversationSession
    if (main === next && id === sessionId) return
    // A replaced view of the same session still owns its pending draw.
    if (id !== sessionId) cancel()
    else if (layer) {
      gazeBounds?.disconnect()
      gazeBounds = trackGazeBounds(window, next, layer)
    }
    stopBurst?.()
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
    bindSession()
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
    function syncList() {
      // On reload the first catalog response can populate an empty status
      // table with ongoing runs. Wait for that baseline before timing starts.
      if (!stopStatus && sessions.list.getSnapshot().phase !== 'pending') {
        trackRuns(true)
        stopStatus = status.subscribe(() => {
          trackRuns(false)
          reconcile()
        })
      }
      bindSession()
    }
    stopList = sessions.list.subscribe(syncList)
    syncList()
  }

  function dispose() {
    if (!operation) return
    cancel()
    stopBurst?.()
    stopBurst = undefined
    window.clearTimeout(retry)
    stopPermission?.()
    stopTurns?.()
    turnSource = stopTurns = undefined
    stopStatus?.()
    stopList?.()
    observer.disconnect()
    suppressed?.removeEventListener?.('change', reconcile)
    motionMedia?.removeEventListener?.('change', reconcile)
    window.removeEventListener('storage', onStorage)
    document.removeEventListener('visibilitychange', reconcile)
    operation = main = sessionId = status = sessions = permission = undefined
    stopPermission = stopStatus = stopList = undefined
    runs.clear()
  }

  function onStorage(event) {
    if (event.key === LAST_SIGNAL && preferences.signalCooldown) reconcile()
  }

  function update(next) {
    if (preferences?.permissionSignalLight !== next.permissionSignalLight) stopBurst?.()
    preferences = next
    const root = document.querySelector('[data-prts-region="operation"]')
    if (!root || (next.signalMode === 'off' && !next.permissionSignal) || next.motion === 'reduced' || !window.MutationObserver) return dispose()
    if (operation === root) return bindSession()
    dispose()
    operation = root
    suppressed = window.matchMedia?.(SUPPRESS_SIGNAL)
    suppressed?.addEventListener?.('change', reconcile)
    motionMedia?.addEventListener?.('change', reconcile)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', reconcile)
    observer = new window.MutationObserver(bindConversation)
    bindConversation()
    connect()
  }

  return { update, dispose }
}
