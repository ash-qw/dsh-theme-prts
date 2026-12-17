export function playSessionPin(pin) {
  const view = pin?.ownerDocument.defaultView
  const style = pin?.dataset.prtsPinSample ?? view?.document.documentElement.dataset.prtsSessionPinStyle
  if (!style || style === 'native' || !pin?.animate || !view?.KeyframeEffect || !('pseudoElement' in view.KeyframeEffect.prototype)
    || view.document.documentElement.dataset.prtsMotion === 'reduced'
    || view.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) return

  const hook = style === 'lapluma'
  const duration = hook ? 400 : 300
  const contact = .15
  const paired = style === 'lappland'
  const stagger = paired ? 120 : 0

  // Keep the cuts on the card and reveal each one at its own impact.
  pin.animate({ backgroundSize: ['0 0', '0 0'] }, { duration: duration * contact })
  if (hook) {
    // Once the point catches, the handle swings about the cut under its own weight.
    const exposed = 'polygon(0 85%, 25% 93%, 25% 100%, 100% 100%, 100% 0, 0 0)'
    pin.animate([
      { offset: 0, transform: 'translate(12%, -40%) rotate(-24deg)', clipPath: exposed, opacity: 0, easing: 'ease-in' },
      { offset: contact, transform: 'translate(-2.25%, -13%) rotate(-15deg)', clipPath: exposed, opacity: 1 },
      { offset: .2, transform: 'translate(0, 0) rotate(-12deg)', clipPath: 'var(--prts-pin-clip)', easing: 'ease-out' },
      { offset: .46, transform: 'rotate(4deg)', easing: 'ease-in-out' },
      { offset: .73, transform: 'rotate(-1.25deg)', easing: 'ease-in-out' },
      { transform: 'rotate(0deg)' },
    ], { pseudoElement: '::after', duration, fill: 'backwards' })
    return
  }

  const land = (pseudoElement, approach, direction, delay = 0) => pin.animate([
    { offset: 0, transform: `translate(${approach}) rotate(${-4 * direction}deg)`, clipPath: 'inset(0)', opacity: 0, easing: 'ease-in' },
    { offset: contact, clipPath: 'inset(0)', opacity: 1 },
    { offset: .2, transform: `translate(0, 0) rotate(${-3 * direction}deg)`, clipPath: 'inset(0 0 11.111%)', easing: 'ease-out' },
    { offset: .38, transform: `rotate(${3 * direction}deg)`, easing: 'ease-in-out' },
    { offset: .7, transform: `rotate(${-direction}deg)`, easing: 'ease-in-out' },
    { transform: 'rotate(0deg)' },
  ], { pseudoElement, duration, delay, fill: 'backwards' })

  if (paired) {
    land('::before', '12%, -31%', -1)
    const firstOnly = 'var(--prts-pin-width, 100%) auto, 0 0'
    pin.animate({ backgroundSize: [firstOnly, firstOnly] }, { delay: duration * contact, duration: stagger })
  }
  land('::after', paired ? '29%, -18%' : '20%, -27%', 1, stagger)
}
