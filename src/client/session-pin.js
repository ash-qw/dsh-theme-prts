export function playSessionPin(pin) {
  const view = pin?.ownerDocument.defaultView
  const style = pin?.dataset.prtsPinSample ?? view?.document.documentElement.dataset.prtsSessionPinStyle
  if (!style || style === 'native' || !pin?.animate || !view?.KeyframeEffect || !('pseudoElement' in view.KeyframeEffect.prototype)
    || view.document.documentElement.dataset.prtsMotion === 'reduced'
    || view.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) return

  // The contact mark belongs to the stationary card. Only the sword pivots.
  const duration = 300
  const contact = .15
  pin.animate([
    { offset: 0, transform: 'translate(20%, -27%) rotate(-4deg)', clipPath: 'inset(0)', opacity: 0, easing: 'ease-in' },
    { offset: contact, clipPath: 'inset(0)', opacity: 1 },
    { offset: .2, transform: 'translate(0, 0) rotate(-3deg)', clipPath: 'inset(0 0 11.111%)', easing: 'ease-out' },
    { offset: .38, transform: 'rotate(3deg)', easing: 'ease-in-out' },
    { offset: .7, transform: 'rotate(-1deg)', easing: 'ease-in-out' },
    { transform: 'rotate(0deg)' },
  ], { pseudoElement: '::after', duration })
  pin.animate({ backgroundSize: ['0 0', '0 0'] }, { duration: duration * contact })
}
