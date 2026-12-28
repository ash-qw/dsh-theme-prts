import { positionSessionPathEffect } from './session-path-effect.js'
import { createSessionResonance } from './session-resonance.js'
import { createSessionElectricity } from './session-electricity.js'

const SESSION_PATH_EFFECTS = new Map([
  ['electric', createSessionElectricity],
  ['resonance', createSessionResonance],
])
const HOVER_SETTLE = 180
const IDLE_DELAY = 15000
const IDLE_FLOW_FRAME = 1000 / 12
const SETTLE_MS = 1600
const WAKE_MS = 320
const ACTIVITY_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel']
const STATIC_TIME = 2.4
const POINT_COUNT = 9
const DEFAULT_FLOW_SPEED = 1

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function number(value) {
  return Number(value.toFixed(3))
}

function readGeometry(lifeline) {
  const start = Number(lifeline?.getAttribute?.('data-prts-lifeline-start'))
  const end = Number(lifeline?.getAttribute?.('data-prts-lifeline-end'))
  const baseline = Number(lifeline?.getAttribute?.('data-prts-lifeline-baseline'))
  const lift = Number(lifeline?.getAttribute?.('data-prts-lifeline-lift'))
  if (![start, end, baseline, lift].every(Number.isFinite) || end <= start || lift <= 0) return null
  return { start, end, baseline, lift }
}

function filamentNodes(lifeline) {
  if (!lifeline) return []
  if (lifeline.matches?.('[data-prts-session-lifeline-filament]')) return [lifeline]
  return Array.from(lifeline.querySelectorAll?.('[data-prts-session-lifeline-filament]') ?? [])
}

function setFilamentPath(filament, path) {
  const layers = Array.from(filament?.querySelectorAll?.('[data-prts-session-lifeline-layer]') ?? [])
  if (layers.length === 0) {
    filament?.setAttribute?.('d', path)
    return
  }
  layers.forEach(layer => layer.setAttribute('d', path))
}

function createSmoothPath(points) {
  if (points.length < 2) return ''
  const commands = [`M ${number(points[0].x)} ${number(points[0].y)}`]
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(0, index - 1)]
    const current = points[index]
    const next = points[index + 1]
    const following = points[Math.min(points.length - 1, index + 2)]
    const firstControl = {
      x: current.x + (next.x - previous.x) / 6,
      y: current.y + (next.y - previous.y) / 6,
    }
    const secondControl = {
      x: next.x - (following.x - current.x) / 6,
      y: next.y - (following.y - current.y) / 6,
    }
    commands.push([
      'C',
      number(firstControl.x),
      number(firstControl.y),
      number(secondControl.x),
      number(secondControl.y),
      number(next.x),
      number(next.y),
    ].join(' '))
  }
  return commands.join(' ')
}

function sampleFlow(u, time, strand) {
  const edgeEnvelope = Math.sin(Math.PI * u) ** .88
  const slowTurn = Math.sin(time * .43 + u * Math.PI * 1.16 + Math.sin(time * .13) * .48)
  const crossCurrent = Math.sin(time * -.29 + u * Math.PI * 2.42 + .7)
  const fineCurrent = Math.sin(time * .19 + u * Math.PI * 3.76 - .9)
  const sharedFlow = slowTurn * .52 + crossCurrent * .24 + fineCurrent * .08

  const fan = Math.sin(Math.PI * u) ** 1.35
  const separation = strand * (.15 + Math.sin(time * .31 + u * Math.PI * 1.48 + strand * .8) * .1)
  const independentDrift = Math.sin(time * (.36 + strand * .021) + u * Math.PI * 2.18 + strand * 1.35) * .055
  return edgeEnvelope * clamp(sharedFlow + fan * separation + independentDrift, -.9, .9)
}

export function createSessionLifelinePath(geometry, time = STATIC_TIME, strength = 1, strand = 0) {
  const { start, end, baseline, lift } = geometry
  const span = end - start
  const tension = clamp(strength, 0, 1)
  const points = []
  for (let index = 0; index < POINT_COUNT; index += 1) {
    const u = index / (POINT_COUNT - 1)
    points.push({
      x: start + span * u,
      y: baseline - lift * sampleFlow(u, time, strand) * tension,
    })
  }
  return createSmoothPath(points)
}

export function configureSessionLifeline(lifeline, { start, end, baseline, lift }) {
  if (!lifeline) return false
  const geometry = { start, end, baseline, lift }
  lifeline.setAttribute('data-prts-lifeline-start', String(number(start)))
  lifeline.setAttribute('data-prts-lifeline-end', String(number(end)))
  lifeline.setAttribute('data-prts-lifeline-baseline', String(number(baseline)))
  lifeline.setAttribute('data-prts-lifeline-lift', String(number(lift)))
  positionSessionPathEffect(lifeline, geometry)
  filamentNodes(lifeline).forEach((filament, index, filaments) => {
    const strand = filaments.length === 1 ? 0 : index - (filaments.length - 1) / 2
    setFilamentPath(filament, createSessionLifelinePath(geometry, STATIC_TIME, 1, strand))
  })
  return true
}

export function createSessionLifelineAnimator({ document, window }) {
  const requestFrame = window?.requestAnimationFrame?.bind(window)
    ?? (callback => window?.setTimeout?.(() => callback(Date.now()), 1000 / 60))
  const cancelFrame = window?.cancelAnimationFrame?.bind(window)
    ?? window?.clearTimeout?.bind(window)
  const touchPointer = window?.matchMedia?.('(hover: none), (pointer: coarse)')
  const MotionObserver = window?.MutationObserver

  let frame
  let idleTimer, deadline, flowTimer, nextDraw
  let idle = false
  let rest = 0
  let lastTime
  let flowTime = STATIC_TIME
  let strength = 1
  let row
  let lifeline
  let filaments = []
  let scrolling = false
  let hovered = false
  let motionObserver
  let visibilityObserver
  let rowVisible = true
  let pathEffect
  let effectFactory

  // Only input moves the deadline. Streaming updates and repeated scans of
  // the same card must not restart either the timer or a settled effect.
  const now = () => window.performance?.now() ?? Date.now()
  function onInput(event) {
    if (event.type === 'pointermove' && !event.movementX && !event.movementY) return
    deadline = now() + IDLE_DELAY
    if (idle) {
      idle = false
      cancel()
      syncMotion()
    }
  }

  function checkIdle() {
    idleTimer = undefined
    const remaining = deadline - now()
    if (remaining > 0) idleTimer = window.setTimeout(checkIdle, remaining)
    else {
      idle = true
      syncMotion()
    }
  }

  function observeInput(enabled) {
    if (!window?.setTimeout) return
    if (enabled && deadline === undefined) {
      idle = false
      deadline = now() + IDLE_DELAY
      for (const type of ACTIVITY_EVENTS) document.addEventListener(type, onInput, { capture: true, passive: true })
    } else if (!enabled && deadline !== undefined) {
      for (const type of ACTIVITY_EVENTS) document.removeEventListener(type, onInput, true)
      window.clearTimeout(idleTimer)
      deadline = idleTimer = undefined
      idle = false
    }
    if (enabled && !idle && idleTimer === undefined) idleTimer = window.setTimeout(checkIdle, deadline - now())
  }

  function render() {
    const geometry = readGeometry(lifeline)
    if (!geometry || filaments.length === 0) return false
    filaments.forEach((filament, index) => {
      const strand = filaments.length === 1 ? 0 : index - (filaments.length - 1) / 2
      setFilamentPath(filament, createSessionLifelinePath(geometry, flowTime, strength, strand))
    })
    return true
  }

  function canAnimate() {
    return Boolean(
      // The sand sheet moves on the compositor. Hiding and rebuilding it on
      // every wheel burst costs more than keeping the visible sheet moving.
      rowVisible && (!scrolling || effectFactory === createSessionResonance) && row?.isConnected
      && lifeline?.isConnected
      && !touchPointer?.matches
      && !row.hasAttribute('data-prts-session-touch')
      && !row.hasAttribute('data-prts-row-menu-open')
      && (row.hasAttribute('data-prts-selection-target') ? row.getAttribute('data-prts-selection-target') === 'true' : row.getAttribute('aria-selected') === 'true')
      && document?.visibilityState !== 'hidden'
      && document?.documentElement?.dataset?.prtsSessionFlow !== 'off'
      && !motionReduced()
    )
  }

  function currentFlowSpeed() {
    const value = Number(document?.documentElement?.dataset?.prtsSessionFlowSpeed)
    return Number.isFinite(value) ? clamp(value, .25, 2) : DEFAULT_FLOW_SPEED
  }

  function cancel() {
    if (frame !== undefined) cancelFrame?.(frame)
    if (flowTimer !== undefined) window.clearTimeout(flowTimer)
    flowTimer = nextDraw = frame = undefined
    lastTime = undefined
  }

  function needsFrame() {
    return canAnimate() && (!hovered || strength > 0)
  }

  function schedule() {
    if (frame !== undefined || flowTimer !== undefined || !needsFrame()) return
    if (idle && !hovered) {
      // No full-refresh polling. Keep simulation time independent of the
      // timer cadence and skip missed samples instead of replaying them.
      const time = now()
      nextDraw = (nextDraw ?? time) + IDLE_FLOW_FRAME
      if (nextDraw <= time) nextDraw = time + IDLE_FLOW_FRAME
      flowTimer = window.setTimeout(() => {
        flowTimer = undefined
        tick(now())
      }, nextDraw - time)
    } else frame = requestFrame?.(tick)
  }

  function tick(time) {
    frame = undefined
    if (!canAnimate()) {
      lastTime = undefined
      return
    }
    const now = Number.isFinite(time) ? time : Date.now()
    if (lastTime === undefined) lastTime = now
    const elapsed = Math.min(idle ? Infinity : 100, Math.max(0, now - lastTime))
    lastTime = now
    flowTime += elapsed / 1000 * currentFlowSpeed()
    const target = hovered ? 0 : 1
    if (strength !== target) {
      const step = elapsed / HOVER_SETTLE
      strength = target > strength
        ? Math.min(target, strength + step)
        : Math.max(target, strength - step)
    }
    render()
    schedule()
  }

  function motionReduced() {
    return document?.documentElement?.dataset?.prtsMotion === 'reduced'
  }

  // Scrolling moves rows under the pointer without granting them hover.
  function rowHovered() {
    return !touchPointer?.matches && !row?.hasAttribute('data-prts-session-touch') && Boolean(row?.hasAttribute('data-prts-row-hover'))
  }

  function restAmount() {
    return rest * rest * (3 - 2 * rest)
  }

  function syncPath(enabled = canAnimate()) {
    const selecting = effectFactory === createSessionResonance && row.getAttribute('data-prts-selection-target') === 'true'
    const visible = (!hovered || selecting) && enabled
    const amount = restAmount()
    pathEffect.sync({
      running: visible && rest < 1, reduced: motionReduced(),
      speed: currentFlowSpeed() * (1 - amount),
    })
    if (visible && rest !== Number(idle) && frame === undefined) {
      lastTime ??= now()
      frame = requestFrame(settlePath)
    } else if (!visible) cancel()
  }

  function settlePath(time) {
    frame = undefined
    const elapsed = Math.max(0, time - lastTime)
    lastTime = time
    rest = clamp(rest + elapsed / (idle ? SETTLE_MS : -WAKE_MS), 0, 1)
    pathEffect.setRest(restAmount())
    if (rest === Number(idle)) lastTime = undefined
    syncPath()
  }

  function syncMotion() {
    hovered = rowHovered()
    const settings = document?.documentElement?.dataset
    const factory = settings?.prtsSessionFlow === 'off' ? undefined : SESSION_PATH_EFFECTS.get(settings?.prtsSessionFlowStyle)
    if (factory !== effectFactory) {
      cancel()
      rest = 0
      pathEffect?.dispose()
      pathEffect = undefined
      effectFactory = factory
      if (!factory) render()
    }
    const enabled = canAnimate()
    const mode = settings?.prtsSessionPlayback ?? 'auto'
    const wasIdle = idle
    observeInput(enabled && mode === 'auto')
    if (mode !== 'auto' || !enabled) idle = mode === 'eco'
    if (wasIdle !== idle) cancel()
    if (lifeline && factory) {
      pathEffect ??= factory(lifeline, readGeometry(lifeline))
      // A permanent baseline needs no startup animation, even on a new row.
      if ((mode === 'eco' || !enabled) && rest !== Number(idle)) {
        rest = Number(idle)
        pathEffect.setRest(rest)
      }
      syncPath(enabled)
      return
    }
    if (enabled) {
      schedule()
      return
    }
    cancel()
    if (lifeline && motionReduced()) {
      flowTime = STATIC_TIME
      strength = 1
      render()
    }
  }

  function detachRow() {
    rest = 0
    if (row) visibilityObserver?.unobserve(row)
    pathEffect?.dispose()
    pathEffect = undefined
  }

  function attachObservers() {
    document?.addEventListener?.('visibilitychange', syncMotion)
    touchPointer?.addEventListener?.('change', syncMotion)
    if (!visibilityObserver && typeof window?.IntersectionObserver === 'function') {
      visibilityObserver = new window.IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.target === row) rowVisible = entry.isIntersecting
        }
        syncMotion()
      })
      if (row) visibilityObserver.observe(row)
    }
    if (!motionObserver && typeof MotionObserver === 'function' && document?.documentElement) {
      motionObserver = new MotionObserver(syncMotion)
      motionObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-prts-motion', 'data-prts-session-flow', 'data-prts-session-flow-style', 'data-prts-session-flow-speed', 'data-prts-session-playback'],
      })
    }
  }

  return {
    start() {
      attachObservers()
      syncMotion()
    },
    refreshMotion(changedRow = row) {
      if (changedRow === row) syncMotion()
    },
    setScrolling(value) {
      scrolling = value
      syncMotion()
    },
    setTarget(nextRow, nextLifeline) {
      if (row === nextRow && lifeline === nextLifeline) {
        syncMotion()
        return
      }
      cancel()
      detachRow()
      row = nextRow
      lifeline = nextLifeline
      filaments = filamentNodes(lifeline)
      hovered = rowHovered()
      // The pointer already hit this row. Start its effect on the selection
      // frame, before the first asynchronous intersection report.
      rowVisible = hovered || !visibilityObserver
      if (row) visibilityObserver?.observe(row)
      flowTime = STATIC_TIME
      strength = hovered ? 0 : 1
      render()
      syncMotion()
    },
    dispose() {
      scrolling = false
      observeInput(false)
      cancel()
      detachRow()
      row = undefined
      lifeline = undefined
      filaments = []
      visibilityObserver?.disconnect()
      visibilityObserver = undefined
      motionObserver?.disconnect()
      motionObserver = undefined
      document?.removeEventListener?.('visibilitychange', syncMotion)
      touchPointer?.removeEventListener?.('change', syncMotion)
    },
  }
}
