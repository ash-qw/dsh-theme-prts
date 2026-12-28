import { ensureFacilityGraphic, ensureSessionLifeline, renderFacilityGraphic } from '../../src/client/facility-vector.js'
import { createSessionLifelinePath } from '../../src/client/session-lifeline.js'
import { createSessionElectricity } from '../../src/client/session-electricity.js'
import { createSessionResonance, SAND_SHEET } from '../../src/client/session-resonance.js'

export const defaults = { fps: 12, speed: .5, duration: 1.6 }
export const width = 240
export const height = 42

// A single timeline for the four treatments. Only the transition needs to
// change the animation parameters every frame. Never run an idle polling loop.
export function createPlayer(owner, kind, mode, offset = 0) {
  const svg = ensureFacilityGraphic(document, owner, { kind: 'session', texture: 'pickup', topNotch: true, sessionNotch: true })
  const line = svg.querySelector('[data-prts-session-lifeline]')
  ensureSessionLifeline(line)
  renderFacilityGraphic(owner, { width, height })
  // The production geometry is written when a filament is present.
  if (kind !== 'flow') line.replaceChildren()
  const geometry = Object.fromEntries(['start', 'end', 'baseline', 'lift'].map(key =>
    [key, Number(line.getAttribute('data-prts-lifeline-' + key))]))
  const strands = [...line.children]
  const factory = { resonance: createSessionResonance, electric: createSessionElectricity }[kind]
  const effect = factory?.(line, geometry)
  effect?.sync({ running: true, reduced: false, speed: 1 })
  const animations = owner.getAnimations({ subtree: true })
  const grains = owner.querySelector('[data-prts-sand-frames]')
  const supported = !effect || animations.length > 0
  let phase = 0, last, timer, frame, strength = 1, speed = 1, fps = 0
  let running = false, intervalStart = 0

  function drawFlow() {
    for (const [index, strand] of strands.entries()) {
      const path = createSessionLifelinePath(geometry, 2.4 + phase / 1000, strength, index - 1)
      for (const layer of strand.querySelectorAll('[data-prts-session-lifeline-layer]')) layer.setAttribute('d', path)
    }
  }

  function advance(now) {
    if (running) phase += Math.max(0, now - last) * speed
    last = now
  }

  function tick() {
    const now = performance.now()
    advance(now)
    drawFlow()
    if (!fps) frame = requestAnimationFrame(tick)
    else {
      // Use absolute deadlines so the animation never runs slower just
      // because a timer fired late. Skip elapsed slots after a long task.
      const interval = 1000 / fps
      intervalStart += interval
      if (intervalStart <= now) intervalStart = now + interval
      timer = setTimeout(tick, Math.max(0, intervalStart - performance.now()))
    }
  }

  function stopClock() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    running = false
  }

  function configure(idle, settings, play, reset = false) {
    const now = performance.now()
    advance(now)
    const rest = mode === 'D' ? idle : 0
    const nextSpeed = mode === 'C' ? 1 - idle * (1 - settings.speed) : 1 - rest
    const limited = (mode === 'B' || mode === 'C') && idle === 1
    const cap = limited ? settings.fps : 0
    const nextRunning = play && nextSpeed > 0 && supported
    const reschedule = reset || running !== nextRunning || fps !== cap
    if (reset) phase = offset
    if (reschedule) stopClock()
    speed = nextSpeed
    fps = cap
    strength = 1 - .48 * rest
    if (kind === 'flow') {
      if (reschedule || !nextRunning) drawFlow()
      if (nextRunning && !running) {
        intervalStart = now
        running = true
        tick()
      }
      return
    }

    if (mode === 'D') effect.setRest(rest)
    for (const animation of animations) {
      const duration = animation.effect.getTiming().duration
      // Quantize progress over the entire loop. Dividing by playback rate
      // keeps the requested cap in real seconds, including at half speed.
      const steps = Math.round(duration / 1000 * cap / (speed || 1))
      const nativeSand = grains && cap >= SAND_SHEET.fps * speed
      const easing = cap && !nativeSand ? 'steps(' + steps + ')' : 'linear'
      if (animation.effect.getTiming().easing !== easing) animation.effect.updateTiming({ easing })
      if (reset) animation.currentTime = offset
      if (speed && animation.playbackRate !== speed) animation.updatePlaybackRate(speed)
      if (nextRunning && animation.playState !== 'running') animation.play()
      if (!nextRunning && animation.playState !== 'paused') animation.pause()
    }
    running = nextRunning
  }
  return {
    configure, supported,
    get running() { return running },
    dispose() { stopClock(); effect?.dispose() },
  }
}
