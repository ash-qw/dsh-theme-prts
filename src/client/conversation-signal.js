import { LINES, DISCONNECT, renderCaption } from './signal-lines.js'
import { isMotionReduced, MOTION_QUERY, themeMotionReduced } from './motion.js'
import { planEyeMotion, applyEyeMotion, lidAnimation, trimEyeMotion } from './eye-performance.js'
import { signalEye } from './signal-eye.js'
import { animateDrift, prepareDrift } from './signal-corruption.js'
import { prepareRelayBands, signalFilters } from './signal-glitch.js'

const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const LAST_SIGNAL = 'dsh.ui.prts.lastSignal'
const LAST_LINE = 'dsh.ui.prts.lastSignalLine'
const START_DELAY_MS = 500
const START_WINDOW_MS = 5000
const MODAL = 'dialog[open], [aria-modal="true"]:not([hidden], [aria-hidden="true"])'
const MINUTE_MS = 60_000
const SIGNAL_DURATION_MS = 9000
const EYE_CONTACT_MS = SIGNAL_DURATION_MS / 2
const DROP_DURATION_MS = 1000
const FADE_AT_MS = 7500
const DISCONNECT_AT_MS = 6930
const READING_MS = 2000
const FULL_ACCESS = 'danger-full-access'
const ACCESS_DELAY_MS = 250
const SUPPRESS_SIGNAL = '(max-width: 640px), (pointer: coarse) and (max-height: 640px), (forced-colors: active)'

// Keep the original odds: 80% below, 10% down each side.
function captionSide() {
  const roll = Math.random()
  return roll < .8 ? 0 : roll < .9 ? -1 : 1
}

// Keep the search and eye contact on the authored clock. Only extend
// the open-eye interval when the last glyph needs more reading time.
function sceneTiming(line, dropRoll) {
  const ready = EYE_CONTACT_MS + line.decodeTime + READING_MS
  const exit = line === DISCONNECT ? DISCONNECT_AT_MS : FADE_AT_MS
  let dropAt
  if (dropRoll !== undefined) {
    // One in five losses interrupts the search before any caption appears.
    if (dropRoll < .2) dropAt = 2500 + Math.floor((EYE_CONTACT_MS - 2500) * dropRoll / .2)
    else {
      const latest = Math.max(FADE_AT_MS, ready + 400)
      dropAt = ready + Math.round((latest - ready) * (dropRoll - .2) / .8)
    }
  }
  const extra = Math.max(0, (dropAt ?? ready) - exit)
  return { line, dropAt, extra, duration: SIGNAL_DURATION_MS + extra }
}

function chooseScene(previous, random) {
  if (!previous) return sceneTiming(LINES[0])
  // One draw for mutually exclusive scenes. The relay takes 8% from
  // natural closes without changing either kind of disconnect.
  const roll = random()
  if (roll < .02 && previous !== DISCONNECT.text) return sceneTiming(DISCONNECT)
  const pool = LINES.filter(line => line.text !== previous)
  const line = pool[Math.floor(random() * pool.length)]
  const dropRoll = roll >= .02 && roll < .37 ? random() : undefined
  return { ...sceneTiming(line, dropRoll), relay: roll >= .37 && roll < .45 }
}

function renderSignalFrame(document, { line, dropAt, relay, extra }, remember) {
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.prtsConversationSignal = 'gaze'
  layer.dataset.prtsExpression = line.mood
  layer.style.setProperty('--prts-signal-duration', SIGNAL_DURATION_MS + 'ms')
  const frame = document.createElement('div')
  frame.setAttribute('data-prts-signal-frame', '')
  if (relay) layer.setAttribute('data-prts-signal-relay', '')
  const bands = relay && frame.animate ? [] : undefined
  frame.innerHTML = signalEye(relay, dropAt !== undefined || line === DISCONNECT, bands)
  const eye = frame.firstElementChild
  eye.remove()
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
  layer.style.setProperty('--prts-caption-end', (FADE_AT_MS + extra) + 'ms')
  if (line === DISCONNECT) {
    layer.setAttribute('data-prts-signal-disconnect', '')
    layer.style.setProperty('--prts-drop-at', (DISCONNECT_AT_MS + extra) + 'ms')
  }
  if (dropAt !== undefined) {
    layer.setAttribute('data-prts-signal-drop', '')
    layer.style.setProperty('--prts-drop-at', dropAt + 'ms')
    layer.style.setProperty('--prts-drop-duration', DROP_DURATION_MS + 'ms')
  }
  const screen = document.createElement('div')
  screen.setAttribute('data-prts-signal-screen', '')
  layer.append(local, screen)
  const relayBands = bands && prepareRelayBands(layer, eye, bands)
  return { layer, frame, eye, relayBands }
}

function planDrift(document, scene, beats) {
  const disconnect = scene.line === DISCONNECT
  const lossAt = disconnect ? DISCONNECT_AT_MS + scene.extra : scene.dropAt ?? scene.duration
  return prepareDrift(document, scene.duration, lossAt, scene.relay, beats, disconnect ? 360 : DROP_DURATION_MS)
}

// Both interruptions reuse the opening and recognition poses. Only
// retime the gaze, leaving the caption and interference on cue.
function holdGaze(layer, { dropAt, relay, extra, duration: sceneDuration }, animations) {
  const canRetime = layer.ownerDocument.defaultView.CSS?.supports('animation-timing-function', 'linear(0, 1)')
  if (relay && !canRetime) return
  const at = ms => 100 * ms / sceneDuration + '%'
  for (const animation of animations) {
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
    if (!lidAnimation.test(animation.animationName)) continue
    if (relay) {
      // Hold through the signal interruption (6.36s), then smile and catch up
      // during the still pose before the usual closing blink.
      animation.effect.updateTiming({
        easing: `linear(0, .64 ${at(5760)} ${at(6390)}, .72 ${at(7020 + extra)}, .80667 ${at(7260 + extra)}, 1)`,
      })
      continue
    }
    animation.effect.updateTiming(canRetime
      ? { easing: `linear(0, .64 ${at(5760)}, .645 ${at(6030)}, .66 ${at(6300)},
          .665 ${at(6570 + extra)} ${at(6750 + extra)}, .64 ${at(7110 + extra)},
          .62 ${at(7470 + extra)}, .59 ${at(7920 + extra)} 100%)` }
      : { iterations: .64 })
  }
}

// Stretch only the steady gaze after the relay (6.36 s) and before
// the earliest exit (6.93 s). Leave the letter and interference clocks alone.
function extendReading(layer, extra, animations) {
  if (!extra) return
  const linear = layer.ownerDocument.defaultView.CSS?.supports('animation-timing-function', 'linear(0, 1)')
  for (const { effect, animationName } of animations) {
    const { duration, delay } = effect.getTiming()
    if (duration !== SIGNAL_DURATION_MS && !animationName?.startsWith('prts-signal-caption')) continue
    const span = duration + extra
    const start = 6400 - delay, end = 6850 - delay
    if (linear) {
      effect.updateTiming({
        duration: span,
        easing: `linear(0, ${start / duration} ${100 * start / span}%, ${end / duration} ${100 * (end + extra) / span}%, 1)`,
      })
    } else {
      // Older engines can still move the closing poses independently.
      const frames = effect.getKeyframes().map(frame => {
        const ms = frame.offset * duration
        const progress = Math.min(1, Math.max(0, (ms - start) / (end - start)))
        return { ...frame, offset: (ms + progress * extra) / span }
      })
      // Some engines expose CSS path frames but reject writing them back.
      try { effect.setKeyframes(frames) } catch { continue }
      effect.updateTiming({ duration: span })
    }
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
function trackGazeBounds(window, main, { layer, relayBands }) {
  const scroll = main.querySelector('[data-conversation-scroll]') ?? main
  const seat = scroll.querySelector(':scope > [data-composer-seat]') ?? main.querySelector('[data-composer-seat]')
  const caption = layer.querySelector('[data-prts-signal-caption]')
  const frame = layer.querySelector('[data-prts-signal-frame]')
  // Pick once per scene, independently of the probability and line draws.
  const side = caption && captionSide()
  let lastSize
  function measure() {
    const bounds = layer.getBoundingClientRect()
    const body = scroll.getBoundingClientRect()
    const composer = seat?.getBoundingClientRect()
    const bottom = composer?.height ? Math.min(body.bottom, composer.top) : body.bottom
    const inset = [body.top - bounds.top, bounds.right - body.right, bounds.bottom - bottom, body.left - bounds.left]
    // The initial ResizeObserver delivery often repeats the opening layout.
    // Avoid clearing a vertical caption's constraints and forcing it twice.
    const size = [bounds.width, bounds.height, ...inset, caption?.offsetWidth, caption?.offsetHeight]
    if (lastSize?.every((value, i) => value === size[i])) return relayBands?.resize()
    layer.style.setProperty('--prts-signal-inset', inset.map(px => Math.max(0, px) + 'px').join(' '))
    layer.style.setProperty('--prts-signal-top', Math.max(0, inset[0]) + 'px')
    if (caption) placeCaption(caption, frame, side)
    lastSize = size
    relayBands?.resize()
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
  layer.innerHTML = '<svg width="0" height="0" focusable="false"><defs>' + signalFilters(prefix, { layer, light })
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

export function createConversationSignal({ document, window, getSessionStatus, getSessions, signalCss, random = Math.random }) {
  const runs = new Map()
  let preferences, operation, main, sessionId, status, sessions, permission
  const motionMedia = window.matchMedia?.(MOTION_QUERY)
  let observer, gazeBounds, suppressed, stopStatus, stopList, stopPermission, retry, timer, activeView
  let lastShown = 0
  let lastLine
  let idle, opening, modalObserver, signalSheet
  let stopBurst, turnSource, stopTurns

  function rememberLine(line) {
    lastLine = line
    try { window.localStorage.setItem(LAST_LINE, line) } catch {}
  }

  function clearWait() {
    cancelPreparation()
    modalObserver?.disconnect()
    modalObserver = undefined
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
  }

  function cancel() {
    clearWait()
    opening = undefined
    gazeBounds?.disconnect()
    gazeBounds = undefined
    activeView?.host.remove()
    activeView = undefined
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

  function canDisplay() {
    return preferences.signalMode !== 'off' && activeConversation()
      && (preferences.signalMode === 'all' || permission?.getSnapshot()?.currentValue === FULL_ACCESS)
  }

  function selected() {
    return preferences.signalFrequency === 100 || random() < preferences.signalFrequency / 100
  }

  function previousLine() {
    try { return window.localStorage.getItem(LAST_LINE) ?? lastLine } catch { return lastLine }
  }

  function prepare(previous) {
    const scene = chooseScene(previous, random)
    const view = renderSignalFrame(document, scene, rememberLine)
    const motion = planEyeMotion({ first: !previous, ...scene })
    // Isolate the animated SVG from the host application’s document-wide
    // selectors. Keep all local fragment references in the same tree.
    view.host = view.layer
    if (signalCss) {
      const host = document.createElement('div')
      host.setAttribute('data-prts-signal-host', '')
      const root = host.attachShadow({ mode: 'open' })
      if ('adoptedStyleSheets' in root && window.CSSStyleSheet?.prototype.replaceSync) {
        if (!signalSheet) {
          signalSheet = new window.CSSStyleSheet()
          signalSheet.replaceSync(signalCss)
        }
        root.adoptedStyleSheets = [signalSheet]
      } else {
        const style = document.createElement('style')
        style.textContent = signalCss
        root.append(style)
      }
      root.append(view.layer)
      view.host = host
    }
    return { previous, scene, view, motion }
  }

  function cancelPreparation() {
    if (idle !== undefined) window.cancelIdleCallback(idle)
    idle = undefined
  }

  // Use spare time during the existing start delay. Nothing is attached,
  // played or remembered until the live session passes the checks in show().
  function scheduleOpening(run, delay) {
    opening = run
    let ready
    timer = window.setTimeout(() => show(run, false, ready), delay)
    if (!window.requestIdleCallback || !window.cancelIdleCallback || delay <= 0) return
    // Streaming can keep the main thread busy for the entire delay. Give
    // each stage a deadline so the first paint need not decode every filter.
    const budget = { timeout: Math.min(50, Math.ceil(delay / 3)) }
    let images
    function warm(deadline) {
      idle = undefined
      const pendingImages = images
      if (!ready) {
        ready = prepare(previousLine())
        if (!ready.view.eye.animate) return
      } else if (!ready.drift) {
        ready.drift = planDrift(document, ready.scene, ready.motion.beats)
        const sources = [...ready.drift.filters.querySelectorAll('feImage'), ...ready.view.eye.querySelectorAll('feImage, image')]
        images = [...new Set(sources.map(image => image.getAttribute('href')))]
      }
      if (pendingImages || (images && deadline.didTimeout)) {
        // SVG feImage starts decoding when connected. Seed the image cache
        // in small batches because decoding continues after this callback.
        const batch = deadline.didTimeout ? 8 : 4
        for (let i = 0; i < batch && images.length; i++) {
          if (!deadline.didTimeout && deadline.timeRemaining() <= 2) break
          const image = new window.Image()
          image.src = images.pop()
        }
        if (!images.length) return
      }
      idle = window.requestIdleCallback(warm, images ? { timeout: 1 } : budget)
    }
    idle = window.requestIdleCallback(warm, budget)
  }

  // A dialog can close without a session update. Watch only the blocking
  // element and its removal path, and release the prepared scene at expiry.
  function waitForDialog(dialog, run, ready, remaining) {
    modalObserver = new window.MutationObserver(() => {
      if (!dialog.isConnected || !dialog.matches(MODAL)) show(run, false, ready)
    })
    modalObserver.observe(dialog, { attributeFilter: ['open', 'hidden', 'aria-hidden', 'aria-modal'] })
    for (let parent = dialog.parentNode; parent; parent = parent.parentNode) {
      modalObserver.observe(parent, { childList: true })
    }
    timer = window.setTimeout(() => {
      cancel()
      reconcile()
    }, remaining)
  }

  function show(run, repeat = false, ready) {
    clearWait()
    if (runs.get(sessionId) !== run || run.ended) return
    const state = status?.getSnapshot().get(sessionId)
    if (!canDisplay() || state?.pendingInteraction || state?.running !== true) return reconcile()
    const remaining = START_WINDOW_MS - (window.performance.now() - run.startedAt)
    const dialog = document.querySelector(MODAL)
    if (cooldownEnd() > Date.now() || (!repeat && remaining <= 0)) {
      opening = undefined
      return reconcile()
    }
    if (dialog) return repeat ? reconcile() : waitForDialog(dialog, run, ready, remaining)
    opening = undefined
    lastLine = previousLine()
    // A different tab can finish another line during the delay.
    if (!ready || ready.previous !== lastLine) ready = prepare(lastLine)
    const { scene, view, motion } = ready
    const { layer } = view
    activeView = view
    operation.append(view.host)
    // The frame has a fixed aspect ratio. Resolve the transcript insets and
    // caption before attaching the SVG so it only needs the final layout.
    gazeBounds = trackGazeBounds(window, main, view)
    view.frame.prepend(view.eye)
    view.relayBands?.play()
    lastShown = Date.now()
    try { window.localStorage.setItem(LAST_SIGNAL, String(lastShown)) } catch {}
    run.repeat = nextAppearance(lastShown)
    // Read once before changing keyframes. A second query would force the
    // browser to resolve the just-written SVG paths during the opening.
    const animations = (scene.extra ? layer : view.eye).getAnimations?.({ subtree: true }) ?? []
    const beats = applyEyeMotion(view.eye, motion, animations)
    extendReading(layer, scene.extra, animations)
    if (scene.relay || scene.dropAt !== undefined) holdGaze(layer, scene, animations)
    if (beats) trimEyeMotion(animations, scene.extra)
    if (view.eye.animate) {
      // If the engine rejected the custom lids, use the fallback blink clock.
      const drift = (beats && ready.drift) || planDrift(document, scene, beats)
      animateDrift(view.eye.querySelector('[data-prts-eye-drift]'), scene.duration, drift)
    }
    timer = window.setTimeout(() => {
      cancel()
      reconcile()
    }, scene.dropAt === undefined ? scene.duration : scene.dropAt + DROP_DURATION_MS)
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
      if (state.running && !runs.has(id)) runs.set(id, { startedAt, attempted: initial || document.hidden, initial })
    }
  }

  function reconcile() {
    if (!preferences.permissionSignal || !activeConversation()) stopBurst?.()
    const state = status?.getSnapshot().get(sessionId)
    const run = runs.get(sessionId)
    if (!canDisplay()) {
      if (document.hidden && run) run.attempted = true
      if (timer !== undefined || activeView || opening) cancel()
      return
    }
    if (state?.pendingInteraction) {
      // Keep only the successful draw during approval. No timer or detached
      // SVG needs to survive while waiting for the next status notification.
      if (state.running && state.pendingInteraction.kind === 'approval' && opening && opening === run) clearWait()
      else cancel()
      return
    }
    // Finishing a reply may cancel the delay, but let an eye already on
    // screen close naturally. A new turn always takes over its own timer.
    if (state?.running !== true) {
      if (!activeView && (timer !== undefined || opening)) cancel()
      return
    }
    if (!run || run.ended) return
    if (!run.attempted || (opening === run && timer === undefined)) {
      if (activeView) cancel()
      const elapsed = window.performance.now() - run.startedAt
      if (elapsed >= START_WINDOW_MS) {
        run.attempted = true
        opening = undefined
      } else if (cooldownEnd() <= Date.now()) {
        run.attempted = true
        if (run.repeat) {
          cancel()
          run.repeat = undefined
        }
        if (opening === run || selected()) {
          scheduleOpening(run, Math.max(0, START_DELAY_MS - elapsed))
          return
        }
      } else opening = undefined
    }
    // An opening miss or a turn that began during cooldown still participates.
    if (!activeView && (timer === undefined || run.repeat)) scheduleRepeat(run)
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
        if (!activeView) cancel()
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
    if (id !== sessionId) {
      const previous = runs.get(sessionId)
      if (previous) previous.attempted = true
      cancel()
    } else if (activeView) {
      gazeBounds?.disconnect()
      gazeBounds = trackGazeBounds(window, next, activeView)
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
