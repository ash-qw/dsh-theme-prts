import { isMotionReduced, MOTION_QUERY, themeMotionReduced } from './motion.js'
import { signalEye, signalFilters } from './signal-eye.js'

const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const LAST_SIGNAL = 'dsh.ui.prts.lastSignal'
const LAST_LINE = 'dsh.ui.prts.lastSignalLine'
const START_DELAY_MS = 500
const START_WINDOW_MS = 1000
const MINUTE_MS = 60_000
const SIGNAL_DURATION_MS = 9000
const EYE_CONTACT_MS = SIGNAL_DURATION_MS / 2
const DROP_DURATION_MS = 1000
const FULL_ACCESS = 'danger-full-access'
const ACCESS_DELAY_MS = 1000
const SUPPRESS_SIGNAL = '(max-width: 640px), (pointer: coarse) and (max-height: 640px), (forced-colors: active)'

// Horizontal and vertical offsets relative to the eye. The last two
// layouts read from top to bottom down the left or right margin.
const CAPTION_LAYOUTS = [
  [0, 1], [0, -1], [-1, -1], [1, -1], [-1, 1], [1, 1],
  [-1, 0], [1, 0], [-1, 0, true], [1, 0, true],
]

// Stress a phrase, not individual random characters. Split the two longest
// lines at a pause so the same wording reads well in either writing mode.
const LINES = [
  { text: '好久不见。', stress: '好久' },
  { text: '不准忘记我。', stress: '忘记我' },
  { text: '等我。你也要等我。', stress: '等我' },
  { text: '我们也一样能再见面。', stress: '再见面' },
  { text: '但是很可惜……你已经不记得了，对吗？', stress: '不记得', nextLine: '你已经' },
  { text: '不过，我们总还是可以享受共事的时光，对吗？', stress: '时光', nextLine: '享受' },
  { text: '你一直都相信我。', stress: '相信我' },
]
const DISCONNECT = { text: '……暂时没办法借助PRTS来接入了。', stress: 'PRTS' }
const CODE_GLYPHS = '◇01∷╳△┆+'

function chooseDropTime(roll) {
  // One in five losses interrupts the search. Once decoding has begun,
  // let the last glyph resolve (by 5.33s) and remain readable for 500ms.
  if (roll < .2) return 2500 + Math.floor((EYE_CONTACT_MS - 2500) * roll / .2)
  return 5850 + Math.round((7500 - 5850) * (roll - .2) / .8)
}

function chooseScene(previous, random) {
  if (!previous) return { line: LINES[0] }
  // One draw for mutually exclusive endings. A blocked repeat of the
  // special line goes to the natural close, keeping the drop at 35%.
  const roll = random()
  if (roll < .02 && previous !== DISCONNECT.text) return { line: DISCONNECT }
  const pool = LINES.filter(line => line.text !== previous)
  const line = pool[Math.floor(random() * pool.length)]
  const dropAt = roll >= .02 && roll < .37 ? chooseDropTime(random()) : undefined
  return { line, dropAt }
}

function renderCaption(document, { text, stress, nextLine }) {
  const caption = document.createElement('div')
  caption.setAttribute('data-prts-signal-caption', '')
  caption.lang = 'zh-CN'
  // Keep the real characters in the text flow. The temporary codes and
  // cursor follow their positions even when a line wraps mid-scan.
  const words = document.createElement('div')
  const letters = Array.from(text)
  const accent = text.lastIndexOf(stress)
  const split = nextLine ? text.indexOf(nextLine) : -1
  caption.style.setProperty('--prts-decode-step', 720 / letters.length + 'ms')
  letters.forEach((letter, index) => {
    if (index === split) words.append(document.createElement('br'))
    const glyph = document.createElement('span')
    if (index >= accent && index < accent + stress.length) glyph.setAttribute('data-prts-stress', '')
    glyph.dataset.prtsCode = CODE_GLYPHS[index % CODE_GLYPHS.length]
    glyph.dataset.prtsNextCode = CODE_GLYPHS[(index + 3) % CODE_GLYPHS.length]
    glyph.style.setProperty('--prts-letter', index)
    glyph.textContent = letter
    words.append(glyph)
  })
  caption.append(words)
  return caption
}

function renderEye(document, { line, dropAt }, remember) {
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
  if (dropAt === undefined || dropAt >= EYE_CONTACT_MS) {
    const caption = renderCaption(document, line)
    // Only remember lines that actually reach eye contact.
    caption.addEventListener('animationstart', () => remember(line.text), { once: true })
    local.append(caption)
  }
  if (line === DISCONNECT) layer.setAttribute('data-prts-signal-disconnect', '')
  if (dropAt !== undefined) {
    layer.setAttribute('data-prts-signal-drop', '')
    layer.style.setProperty('--prts-drop-at', dropAt + 'ms')
    layer.style.setProperty('--prts-drop-duration', DROP_DURATION_MS + 'ms')
  }
  layer.append(frame, local)
  return layer
}

// Reuse the opening and recognition poses. At 64% the lids start to
// soften, then lift back into eye contact instead of completing the blink.
function holdGaze(layer, dropAt) {
  const eye = layer.querySelector('[data-prts-signal-eye]')
  const canRetime = layer.ownerDocument.defaultView.CSS?.supports('animation-timing-function', 'linear(0, 1)')
  for (const animation of eye.getAnimations?.({ subtree: true }) ?? []) {
    if (dropAt < EYE_CONTACT_MS && animation.animationName?.startsWith('prts-eye-')) {
      // Hold the last received search pose through the brief reconnection,
      // including the delayed iris patch. The breakup mask keeps running.
      const { delay, duration } = animation.effect.getTiming()
      animation.effect.updateTiming({ iterations: (dropAt - delay) / duration })
      continue
    }
    if (!/^prts-eye-(open|lower|shade|lash|highlight|lashes|crease|corner|fold)$/.test(animation.animationName)) continue
    animation.effect.updateTiming(canRetime
      ? { easing: 'linear(0, .64 64%, .645 67%, .66 70%, .665 73% 75%, .64 79%, .62 83%, .59 88% 100%)' }
      : { iterations: .64 })
  }
}

function placeCaption(caption, frame, [dx, dy, vertical]) {
  const area = caption.parentElement
  const width = area.clientWidth
  const height = area.clientHeight
  const x = frame.offsetLeft - area.offsetLeft
  const y = frame.offsetTop - area.offsetTop
  const size = frame.offsetWidth
  const pad = 16
  const fit = (center, extent, limit) => Math.max(pad, Math.min(center - extent / 2, limit - pad - extent))
  const place = (cx, cy) => {
    caption.style.left = fit(cx, caption.offsetWidth, width) + 'px'
    caption.style.top = fit(cy, caption.offsetHeight, height) + 'px'
  }

  // Use the actual typeset size, including wrapped columns and punctuation.
  // If a sidebar opens, fall back to a horizontal line above or below.
  caption.toggleAttribute('data-prts-caption-vertical', !!vertical)
  if (!dy) {
    const gap = size * .38 + pad
    const room = dx < 0 ? x : width - x
    if (gap + caption.offsetWidth + pad <= room && caption.offsetHeight + 2 * pad <= height) {
      return place(x + dx * (gap + caption.offsetWidth / 2), y)
    }
    caption.removeAttribute('data-prts-caption-vertical')
  }
  const above = y - size * .21
  const below = y + size * .18
  const space = caption.offsetHeight + pad
  const useTop = above >= space && (dy < 0 || height - below < space)
  place(x + dx * size * .38, useTop ? above - caption.offsetHeight / 2 : below + caption.offsetHeight / 2)
}

// The sticky composer shares the transcript's scrollport. Follow its top
// edge without moving the eye when a draft grows or the keyboard opens.
function trackInterferenceBounds(window, main, layer) {
  const scroll = main.querySelector('[data-conversation-scroll]') ?? main
  const seat = scroll.querySelector(':scope > [data-composer-seat]') ?? main.querySelector('[data-composer-seat]')
  const caption = layer.querySelector('[data-prts-signal-caption]')
  const frame = layer.querySelector('[data-prts-signal-frame]')
  // Pick once per scene, independently of the probability and line draws.
  const layout = caption && CAPTION_LAYOUTS[Math.floor(Math.random() * CAPTION_LAYOUTS.length)]
  function measure() {
    const bounds = layer.getBoundingClientRect()
    const body = scroll.getBoundingClientRect()
    const composer = seat?.getBoundingClientRect()
    const bottom = composer?.height ? Math.min(body.bottom, composer.top) : body.bottom
    const inset = [body.top - bounds.top, bounds.right - body.right, bounds.bottom - bottom, body.left - bounds.left]
    layer.style.setProperty('--prts-signal-inset', inset.map(px => Math.max(0, px) + 'px').join(' '))
    layer.style.setProperty('--prts-signal-top', Math.max(0, inset[0]) + 'px')
    if (caption) placeCaption(caption, frame, layout)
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

// Share the optical effects with the eye without starting a scene or
// touching its per-turn draw, cooldown, or last spoken line.
export function playPermissionSignal(target, main) {
  const document = target.ownerDocument
  const window = document.defaultView
  if (document.hidden || themeMotionReduced(window) || window.matchMedia?.(SUPPRESS_SIGNAL)?.matches) return
  const scope = main ? 'conversation' : 'settings'
  const duration = main ? 1400 : 420
  const prefix = 'prts-access-' + scope
  let layer = document.createElement('div')
  layer.dataset.prtsPermissionSignal = scope
  layer.setAttribute('aria-hidden', 'true')
  layer.style.setProperty('--prts-burst-time', duration + 'ms')
  for (const effect of ['shift', 'fringe', 'tear', 'blocks']) {
    layer.style.setProperty('--prts-burst-' + effect, 'url(#' + prefix + '-' + effect + ')')
  }
  layer.innerHTML = '<svg width="0" height="0" focusable="false"><defs>' + signalFilters(prefix) + '</defs></svg><div></div>'
  target.append(layer)
  let bounds = main && trackInterferenceBounds(window, main, layer)
  const timer = window.setTimeout(stop, duration)
  function stop() {
    if (!layer) return
    window.clearTimeout(timer)
    bounds?.disconnect()
    layer.remove()
    bounds = layer = undefined
  }
  return stop
}

export function createConversationSignal({ document, window, getSessionStatus, getSessions, random = Math.random }) {
  const runs = new Map()
  let preferences, operation, main, sessionId, status, sessions, permission
  const motionMedia = window.matchMedia?.(MOTION_QUERY)
  let observer, interferenceBounds, suppressed, stopStatus, stopList, stopPermission, retry, timer, layer
  let lastShown = 0
  let lastLine
  let stopBurst

  function rememberLine(line) {
    lastLine = line
    try { window.localStorage.setItem(LAST_LINE, line) } catch {}
  }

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
    return lastShown > 0 && elapsed >= 0 && elapsed < preferences.signalCooldown * MINUTE_MS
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
    if (runs.get(sessionId) !== run) return
    if (!repeat && window.performance.now() - run.startedAt >= START_WINDOW_MS) return
    const state = status?.getSnapshot().get(sessionId)
    if (!canDisplay(state) || state?.running !== true || coolingDown()
      || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden], [aria-hidden="true"])')) return
    if (repeat && !selected()) return
    try { lastLine = window.localStorage.getItem(LAST_LINE) ?? lastLine } catch {}
    const scene = chooseScene(lastLine, random)
    layer = renderEye(document, scene, rememberLine)
    operation.append(layer)
    if (scene.dropAt !== undefined) holdGaze(layer, scene.dropAt)
    interferenceBounds = trackInterferenceBounds(window, main, layer)
    lastShown = Date.now()
    try { window.localStorage.setItem(LAST_SIGNAL, String(lastShown)) } catch {}
    // Only a visible first scene earns one more chance. Keep the offset
    // stable across status updates, switching away and interval changes.
    if (!repeat) run.repeat = { shownAt: window.performance.now(), offset: Math.floor(random() * MINUTE_MS) }
    timer = window.setTimeout(() => {
      cancel()
      reconcile()
    }, scene.dropAt === undefined ? SIGNAL_DURATION_MS : scene.dropAt + DROP_DURATION_MS)
  }

  function scheduleRepeat(run) {
    const repeat = run.repeat
    const due = repeat.shownAt + (preferences.signalCooldown || 1) * MINUTE_MS + repeat.offset
    if (timer !== undefined && repeat.due === due) return
    if (timer !== undefined) window.clearTimeout(timer)
    const remaining = due - window.performance.now()
    if (remaining <= 0) {
      // Returning after the scheduled time must not replay a missed scene.
      timer = run.repeat = undefined
      return
    }
    repeat.due = due
    timer = window.setTimeout(() => {
      run.repeat = undefined
      show(run, true)
    }, remaining)
  }

  // DSH exposes running state without a start time. Record the transition
  // even if the main view or its permissions arrive a little later. Runs
  // already in progress when we subscribe have no known start.
  function trackRuns(initial) {
    const states = status.getSnapshot()
    const startedAt = window.performance.now()
    for (const id of runs.keys()) if (!states.get(id)?.running) runs.delete(id)
    for (const [id, state] of states) {
      if (state.running && !runs.has(id)) runs.set(id, { startedAt, attempted: initial })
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
    if (!run) return
    if (run.attempted) {
      if (run.repeat && !layer) scheduleRepeat(run)
      return
    }
    if (layer) cancel()
    const elapsed = window.performance.now() - run.startedAt
    if (elapsed >= START_WINDOW_MS || coolingDown()) return
    run.attempted = true
    if (selected()) timer = window.setTimeout(() => show(run), Math.max(0, START_DELAY_MS - elapsed))
  }

  function bindPermission() {
    const next = (preferences.permissionSignal || preferences.signalMode === 'full') && sessionId
      ? sessions?.binding?.(sessionId)?.session?.projections?.faceOf('permissions') : undefined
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
              stopBurst = playPermissionSignal(operation, main)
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
    cancel()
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
      bindPermission()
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
    stopStatus?.()
    stopList?.()
    observer.disconnect()
    suppressed?.removeEventListener?.('change', reconcile)
    motionMedia?.removeEventListener?.('change', reconcile)
    document.removeEventListener('visibilitychange', reconcile)
    operation = main = sessionId = status = sessions = permission = undefined
    stopPermission = stopStatus = stopList = undefined
    runs.clear()
  }

  function update(next) {
    preferences = next
    const root = document.querySelector('[data-prts-region="operation"]')
    if (!root || (next.signalMode === 'off' && !next.permissionSignal) || next.motion === 'reduced' || !window.MutationObserver) return dispose()
    if (operation === root) return bindPermission()
    dispose()
    operation = root
    suppressed = window.matchMedia?.(SUPPRESS_SIGNAL)
    suppressed?.addEventListener?.('change', reconcile)
    motionMedia?.addEventListener?.('change', reconcile)
    document.addEventListener('visibilitychange', reconcile)
    observer = new window.MutationObserver(bindConversation)
    bindConversation()
    connect()
  }

  return { update, dispose }
}
