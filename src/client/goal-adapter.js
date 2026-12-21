// GoalBar exposes the phase through its localized label. The live "disarmed"
// state is not part of the persistent goal projection.
const phases = [
  ['active', 'phase.active', '进行中的目标', 'Ongoing Goal'],
  ['disarmed', 'phase.active.disarmed', '待继续的目标', 'Inactive Goal'],
  ['paused', 'phase.paused', '已暂停的目标', 'Paused Goal'],
  ['blocked', 'phase.blocked', '受阻的目标', 'Blocked Goal'],
]

export function createGoalAdapter({ document, window, root, translateGoal }) {
  const docks = new Map()
  const exits = new Set()
  let scope, observer

  function canAnimate() {
    return document.documentElement.dataset.prtsMotion !== 'reduced'
      && !window.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)').matches
  }

  // The native dock is already gone. Animate only the card at its old position,
  // outside the composer's clipping and stacking contexts.
  function eject({ rect, parent, phase, session }) {
    if (!canAnimate() || !parent.isConnected || !scope.contains(parent) || parent.querySelector('[data-goal-bar]')) return
    if (parent.closest('[data-conversation-session]')?.dataset.conversationSession !== session) return
    const card = document.createElement('span')
    card.setAttribute('aria-hidden', 'true')
    card.dataset.prtsGoalEject = ''
    card.dataset.prtsGoalPhase = phase
    card.style.left = rect.left + 'px'
    card.style.top = rect.top + 'px'
    const remove = () => {
      window.clearTimeout(timer)
      card.remove()
      exits.delete(remove)
    }
    const timer = window.setTimeout(remove, 500)
    card.addEventListener('animationend', remove)
    card.addEventListener('animationcancel', remove)
    exits.add(remove)
    document.body.append(card)
  }

  function mount(dock) {
    if (docks.has(dock) || !scope.contains(dock)) return
    let pending
    const sessionId = () => dock.closest('[data-conversation-session]')?.dataset.conversationSession
    function finishFeedback(event) {
      if (event.animationName === 'prts-goal-read') delete dock.dataset.prtsGoalFeedback
    }
    function sync() {
      const bar = dock.firstElementChild
      if (!bar || !dock.isConnected) return
      const label = bar.querySelector(':scope > span:nth-child(2):not([role="alert"])')?.textContent.trim()
      // The editor temporarily replaces the label and objective. Keep the
      // last phase while the native draft is open.
      if (label) {
        const phase = phases.find(([, key, zh, en]) =>
          label === zh || label === en || label === translateGoal?.(key))?.[0] ?? 'unknown'
        if (dock.dataset.prtsGoalPhase !== phase) dock.dataset.prtsGoalPhase = phase
      } else if (!dock.dataset.prtsGoalPhase && bar.querySelector('textarea')) {
        dock.dataset.prtsGoalPhase = 'unknown'
      }
      if (!pending) return
      // Mounting a goal or receiving its live activation is not a user action.
      // Only confirm feedback in the same native bar that received the request.
      if (pending.bar !== bar || pending.session !== sessionId() || bar.querySelector('[role="alert"]')) {
        pending = undefined
        return
      }
      if (pending.action === 'clear') {
        if (bar.querySelector('textarea') || !pending.button.disabled || pending.phase !== dock.dataset.prtsGoalPhase) {
          pending = undefined
          return
        }
        // Retrying dismisses the old error, moving the bottom-anchored bar.
        pending.rect = bar.getBoundingClientRect()
        return
      }
      const confirmed = pending.action === 'save'
        ? label && bar.children[2]?.textContent === pending.objective
        : dock.dataset.prtsGoalPhase === 'active'
      if (!confirmed) return
      if (canAnimate()) dock.dataset.prtsGoalFeedback = pending.action
      pending = undefined
    }
    function capture(event) {
      const bar = dock.firstElementChild
      let button = event.target.closest?.('button')
      if (event.type === 'keydown') {
        if (!event.target.matches('textarea')) return
        if (event.key === 'Escape') {
          pending = undefined
          return
        }
        // Match InlineEditor: Shift+Enter adds a line and IME Enter commits text.
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
        button = bar.querySelector(':scope > div > button:first-child')
      }
      if (!button || button.disabled) return
      pending = undefined
      delete dock.dataset.prtsGoalFeedback
      if (!canAnimate()) return
      const label = button.getAttribute('aria-label')
      const matches = (action, zh, en) => label && [translateGoal?.('action.' + action), zh, en].includes(label)
      const editor = bar.querySelector('textarea')
      if (editor) {
        if (!matches('save', '保存目标', 'Save goal')) return
        const objective = editor.value.trim()
        if (objective) pending = { action: 'save', bar, session: sessionId(), objective }
      } else if (matches('resume', '恢复目标', 'Resume goal')) {
        pending = { action: 'resume', bar, session: sessionId() }
      } else if (button === bar.querySelector(':scope > div > button:nth-child(2)') && matches('clear', '清除目标', 'Clear goal')) {
        pending = {
          action: 'clear', bar, button, parent: dock.parentElement, rect: bar.getBoundingClientRect(),
          phase: dock.dataset.prtsGoalPhase, session: sessionId(),
        }
      }
    }
    sync()
    const changes = new window.MutationObserver(sync)
    changes.observe(dock, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled'] })
    dock.addEventListener('click', capture, true)
    dock.addEventListener('keydown', capture, true)
    dock.addEventListener('animationend', finishFeedback)
    dock.addEventListener('animationcancel', finishFeedback)
    docks.set(dock, (removed) => {
      changes.disconnect()
      dock.removeEventListener('click', capture, true)
      dock.removeEventListener('keydown', capture, true)
      dock.removeEventListener('animationend', finishFeedback)
      dock.removeEventListener('animationcancel', finishFeedback)
      delete dock.dataset.prtsGoalFeedback
      delete dock.dataset.prtsGoalPhase
      docks.delete(dock)
      if (removed && pending?.action === 'clear' && !dock.isConnected) eject(pending)
    })
  }

  function dispose() {
    observer?.disconnect()
    observer = scope = undefined
    for (const release of docks.values()) release(false)
    for (const remove of exits) remove()
  }

  return {
    start() {
      const next = root ?? document?.querySelector('[data-prts-region="operation"]')
      if (scope === next) return
      dispose()
      if (!next || !window?.MutationObserver) return
      scope = next
      for (const dock of scope.querySelectorAll('[data-goal-bar]')) mount(dock)
      observer = new window.MutationObserver(records => {
        for (const [dock, release] of docks) if (!scope.contains(dock)) release(true)
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.nodeType !== 1) continue
            if (node.matches('[data-goal-bar]')) mount(node)
            else if (node.childElementCount) {
              for (const dock of node.querySelectorAll('[data-goal-bar]')) mount(dock)
            }
          }
        }
      })
      observer.observe(scope, { childList: true, subtree: true })
    },
    dispose,
  }
}
