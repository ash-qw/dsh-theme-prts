const CARD_SELECTOR = '[data-composer-card]'
const SEAT_ATTRIBUTE = 'data-prts-glass-seat'
const ACTIVE_ATTRIBUTE = 'data-prts-composer-glass-active'

export function createComposerGlassSurface({ document, window }) {
  const surfaces = new Map()
  let seats = new Set()
  let observer

  // A seat may outlive its card or briefly contain two during navigation.
  function syncSeats() {
    const next = new Set()
    for (const card of surfaces.keys()) {
      const seat = card.closest('[data-composer-seat]')
      if (seat) next.add(seat)
    }
    for (const seat of seats) if (!next.has(seat)) seat.removeAttribute(SEAT_ATTRIBUTE)
    for (const seat of next) if (!seats.has(seat)) seat.setAttribute(SEAT_ATTRIBUTE, '')
    seats = next
  }

  function mount(card) {
    if (surfaces.has(card) || !document.body.contains(card)) return
    const container = document.createElement('div')
    container.setAttribute('data-prts-composer-glass-surface', '')
    container.setAttribute('aria-hidden', 'true')
    const plate = document.createElement('div')
    plate.className = 'glass-surface glass-surface--fallback'
    const sheen = document.createElement('span')
    sheen.className = 'glass-surface__sheen'
    plate.append(sheen)
    container.append(plate)
    card.prepend(container)
    card.setAttribute(ACTIVE_ATTRIBUTE, '')
    surfaces.set(card, container)
  }

  function remove(card, container) {
    container.remove()
    card.removeAttribute(ACTIVE_ATTRIBUTE)
    surfaces.delete(card)
  }

  function onMutations(records) {
    let changed = false
    for (const [card, container] of surfaces) {
      if (!card.matches(CARD_SELECTOR) || !document.body.contains(card)) {
        remove(card, container)
        changed = true
      }
    }
    // The CSS plate follows the card's size, including hidden cards that
    // become visible later. Mount it without reading layout during navigation.
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.matches(CARD_SELECTOR)) mount(record.target)
        changed = true
        continue
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue
        if (node.matches(CARD_SELECTOR)) {
          mount(node)
          changed = true
        }
        for (const card of node.querySelectorAll(CARD_SELECTOR)) {
          mount(card)
          changed = true
        }
      }
    }
    if (changed) syncSeats()
  }

  return {
    start() {
      if (observer || !document?.body || !window?.MutationObserver) return
      document.documentElement.setAttribute('data-prts-composer-enhanced', '')
      for (const card of document.body.querySelectorAll(CARD_SELECTOR)) mount(card)
      syncSeats()
      observer = new window.MutationObserver(onMutations)
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-composer-card', 'data-composer-seat'] })
    },
    dispose() {
      document?.documentElement?.removeAttribute('data-prts-composer-enhanced')
      observer?.disconnect()
      observer = undefined
      for (const [card, container] of surfaces) remove(card, container)
      syncSeats()
    },
  }
}
