import { themeMotionReduced } from './motion.js'

// Each blade leaves along its own approach.
const BACK_BLADE = 'translate(12%, -31%) rotate(4deg)'
const EXPOSED_HOOK = 'polygon(0 85%, 25% 93%, 25% 100%, 100% 100%, 100% 0, 0 0)'
function bladeApproach(style) {
  if (style === 'lapluma') return 'translate(12%, -40%) rotate(-24deg)'
  if (style === 'lappland') return 'translate(29%, -18%) rotate(-4deg)'
  return 'translate(20%, -27%) rotate(-4deg)'
}

function animatedPinStyle(pin) {
  const view = pin?.ownerDocument.defaultView
  const style = pin?.dataset.prtsPinSample ?? view?.document.documentElement.dataset.prtsSessionPinStyle
  if (!style || style === 'native' || !pin?.animate || !view?.KeyframeEffect || !('pseudoElement' in view.KeyframeEffect.prototype)
    || themeMotionReduced(view)
    || view.matchMedia?.('(forced-colors: active)').matches) return
  return style
}

// DSH closes the menu before it commits a pin change. Keep the old timestamp
// out of sight while the card retracts, even if no change follows.
export function deferSessionTime(row) {
  if (!row.hasAttribute('data-prts-session-row')) return
  row.setAttribute('data-prts-menu-closing', '')
  row.ownerDocument.defaultView.setTimeout(() => row.removeAttribute('data-prts-menu-closing'), 220)
}

// DSH's AnimatedRows translates the row itself. Ignore fades, pseudo-elements
// and the independent motion of controls and decorations inside the card.
function rowMovement(row) {
  return row.getAnimations?.().find(({ playState, playbackRate, effect }) =>
    playState === 'running' && playbackRate !== 0 && !effect.pseudoElement
    && Number.isFinite(effect.getComputedTiming().endTime)
    && effect.getKeyframes().some(frame => frame.transform || frame.translate))
}

// Only take over the vertical part of a fresh AnimatedRows glide. Other
// animations can delay the marker, but their keyframes belong to the host.
function pendingGlide(animation) {
  if (!animation?.pending || animation.startTime !== null || animation.playbackRate !== 1) return
  const { effect } = animation
  if (effect.pseudoElement || !effect.setKeyframes || animation.timeline !== effect.target.ownerDocument.timeline) return
  const timing = effect.getTiming()
  if (timing.easing !== 'ease-out' || timing.duration !== effect.getComputedTiming().endTime) return
  const [from, to, extra] = effect.getKeyframes()
  const dy = Number(from?.transform?.match(/^translate\(0px,\s*(-?[\d.]+)px\)$/)?.[1])
  if (!dy || extra || from.opacity == null || to?.opacity !== '1' || to.transform !== 'translate(0px, 0px)') return
  if (from.translate || to.translate) return
  return { effect, timing, dy, frames: [from, to] }
}

// DSH first moves the card into the pinned block, then to its front. The
// compositor can advance past the snapshot DSH takes for the second move.
// A separate translate survives the cancellation of the first transform and
// is present in both measurements, so DSH only animates the extra distance.
function preservePinGlide(row, movement) {
  if (!('translate' in row.style)) return
  // HoverCard wraps each session in its own block-level span.
  const wrapped = row.parentElement.tagName === 'SPAN'
  const entry = wrapped ? row.parentElement : row
  const session = item => wrapped ? item?.firstElementChild : item
  if (!session(entry.previousElementSibling)?.matches('[data-prts-session-row]:has([data-prts-session-pin])')) return

  // Read the displaced neighbors before changing any keyframes.
  const glides = []
  for (let item = entry; item; item = item.nextElementSibling) {
    const card = session(item)
    if (!card?.hasAttribute('data-prts-session-row')) break
    const glide = pendingGlide(card === row ? movement : rowMovement(card))
    if (!glide || (card === row ? glide.dy < 0 : glide.dy > 0)) break
    glides.push(glide)
  }
  if (!glides.length) return
  const translations = glides.map(({ effect, timing, dy, frames }) => {
    for (const frame of frames) delete frame.transform
    effect.setKeyframes(frames)
    return effect.target.animate({ translate: [`0 ${dy}px`, '0 0'] }, timing)
  })
  movement.finished.catch(() => {
    // A reset or unmount cancels the whole group without a replacement.
    if (row.isConnected && row.getAnimations().some(pendingGlide)) return
    for (const translation of translations) translation.cancel()
  })
}

function afterRowMovement(pin, play) {
  const pending = pin.dataset.prtsPinPending
  if (pending !== '' && pending !== 'held' && !pin.hasAttribute('data-prts-pin-moving')) return
  const row = pin.closest('[data-prts-session-row]')
  if (!row?.isConnected) {
    if (pending === 'held') pin.remove()
    return
  }
  const movement = rowMovement(row)
  if (!movement) return play(pin)

  // A new reorder cancels and replaces the previous glide in the same commit.
  const recheck = () => pin.ownerDocument.defaultView.requestAnimationFrame(() => afterRowMovement(pin, play))
  movement.finished.then(recheck, recheck)
}

// A delayed second reorder can start after the blade has already landed.
// Keep layering independent of the marker's visibility and animation.
export function raiseMovingPin(pin) {
  if (pin.dataset.prtsPinPending === '' || pin.hasAttribute('data-prts-pin-moving')) return
  pin.setAttribute('data-prts-pin-moving', '')
  afterRowMovement(pin, marker => marker.removeAttribute('data-prts-pin-moving'))
}

export function queueSessionUnpin(row) {
  if (!animatedPinStyle(row)) return

  // DSH has already removed the indicator. Keep only its decorative slot
  // so the blades travel with the card before withdrawing.
  const document = row.ownerDocument
  const pin = document.createElement('span')
  pin.setAttribute('aria-hidden', 'true')
  pin.setAttribute('data-prts-session-pin', '')
  pin.setAttribute('data-prts-pin-pending', 'held')
  pin.style.pointerEvents = 'none'
  pin.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  const resting = row.querySelector('[data-prts-session-resting]')
  if (resting) resting.append(pin)
  else row.insertBefore(pin, row.querySelector('[data-prts-session-actions]'))
  afterRowMovement(pin, withdrawPin)
}

function withdrawPin(pin) {
  const style = animatedPinStyle(pin)
  if (!style) return pin.remove()
  pin.setAttribute('data-prts-pin-pending', 'leaving')
  const paired = style === 'lappland'
  const clipPath = style === 'lapluma' ? EXPOSED_HOOK : 'inset(0)'
  const withdraw = (pseudoElement, transform, delay = 0) => pin.animate([
    { transform: 'none', opacity: 1 },
    { offset: .3, clipPath, opacity: 1 },
    { transform, clipPath, opacity: 0 },
  ], { pseudoElement, duration: paired ? 150 : 180, delay, easing: 'ease-in', fill: 'both' })
  const blade = withdraw('::after', bladeApproach(style))
  const last = paired ? withdraw('::before', BACK_BLADE, 40) : blade
  pin.animate({ backgroundSize: ['0 0', '0 0'] }, { delay: paired ? 90 : 60, duration: 0, fill: 'forwards' })
  const remove = () => pin.remove()
  last.finished.then(remove, remove)
}

export function queueSessionPin(pin) {
  const row = pin.closest('[data-prts-session-row]')
  if (!row?.isConnected) return
  const movement = rowMovement(row)
  if (movement) preservePinGlide(row, movement)
  if (!animatedPinStyle(pin)) {
    if (movement) raiseMovingPin(pin)
    return
  }
  const view = pin.ownerDocument.defaultView
  pin.setAttribute('data-prts-pin-pending', '')
  // The first frame after a long sidebar update can still have its old timestamp.
  view.requestAnimationFrame(() => view.requestAnimationFrame(() => afterRowMovement(pin, landPin)))
}

function landPin(pin) {
  const release = () => pin.removeAttribute('data-prts-pin-pending')
  if (!pin.hasAttribute('data-prts-session-pin') || !pin.querySelector(':scope > svg')) return release()
  pin.setAttribute('data-prts-pin-pending', 'landing')
  const landing = playSessionPin(pin)
  if (landing) landing.finished.then(release, release)
  else release()
}

export function playSessionPin(pin) {
  const style = animatedPinStyle(pin)
  if (!style) return

  const hook = style === 'lapluma'
  const duration = hook ? 400 : 300
  const contact = .15
  const paired = style === 'lappland'
  const stagger = paired ? 120 : 0

  // Keep the cuts on the card and reveal each one at its own impact.
  pin.animate({ backgroundSize: ['0 0', '0 0'] }, { duration: duration * contact })
  if (hook) {
    // Once the point catches, the handle swings about the cut under its own weight.
    return pin.animate([
      { offset: 0, transform: bladeApproach(style), clipPath: EXPOSED_HOOK, opacity: 0, easing: 'ease-in' },
      { offset: contact, transform: 'translate(-2.25%, -13%) rotate(-15deg)', clipPath: EXPOSED_HOOK, opacity: 1 },
      { offset: .2, transform: 'translate(0, 0) rotate(-12deg)', clipPath: 'var(--prts-pin-clip)', easing: 'ease-out' },
      { offset: .46, transform: 'rotate(4deg)', easing: 'ease-in-out' },
      { offset: .73, transform: 'rotate(-1.25deg)', easing: 'ease-in-out' },
      { transform: 'rotate(0deg)' },
    ], { pseudoElement: '::after', duration, fill: 'backwards' })
  }

  const land = (pseudoElement, transform, direction, delay = 0) => pin.animate([
    { offset: 0, transform, clipPath: 'inset(0)', opacity: 0, easing: 'ease-in' },
    { offset: contact, clipPath: 'inset(0)', opacity: 1 },
    { offset: .2, transform: `translate(0, 0) rotate(${-3 * direction}deg)`, clipPath: 'inset(0 0 11.111%)', easing: 'ease-out' },
    { offset: .38, transform: `rotate(${3 * direction}deg)`, easing: 'ease-in-out' },
    { offset: .7, transform: `rotate(${-direction}deg)`, easing: 'ease-in-out' },
    { transform: 'rotate(0deg)' },
  ], { pseudoElement, duration, delay, fill: 'backwards' })

  if (paired) {
    land('::before', BACK_BLADE, -1)
    const firstOnly = 'var(--prts-pin-width, 100%) auto, 0 0'
    pin.animate({ backgroundSize: [firstOnly, firstOnly] }, { delay: duration * contact, duration: stagger })
  }
  return land('::after', bladeApproach(style), 1, stagger)
}
