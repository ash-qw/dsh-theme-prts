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
function afterRowMovement(pin, play) {
  const pending = pin.dataset.prtsPinPending
  if (pending !== '' && pending !== 'held') return
  const row = pin.closest('[data-prts-session-row]')
  if (!row?.isConnected) {
    if (pending === 'held') pin.remove()
    return
  }
  const movement = row.getAnimations?.().find(({ playState, playbackRate, effect }) =>
    playState === 'running' && playbackRate !== 0 && !effect.pseudoElement
    && Number.isFinite(effect.getComputedTiming().endTime)
    && effect.getKeyframes().some(frame => frame.transform || frame.translate))
  if (!movement) return play(pin)

  // A new reorder cancels and replaces the previous glide in the same commit.
  const recheck = () => pin.ownerDocument.defaultView.requestAnimationFrame(() => afterRowMovement(pin, play))
  movement.finished.then(recheck, recheck)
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
  if (!animatedPinStyle(pin)) return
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
