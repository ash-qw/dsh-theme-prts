// DSH restores the reading position in a layout effect, before DOM observers
// can run. Reuse measured content boxes when the same history becomes the
// main view again. The browser still lays out visible and searched text.
const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const FLOW = MAIN + ' [data-conversation-scroll] [data-chat-flow]'
const ROW = '[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]:not([hidden], [data-turn-process-hidden])'
const TEXT = '[data-text-interaction-source]:only-child'
const UNSTABLE = 'img, video, audio, iframe, canvas, details, [data-code-wrap="false"], [aria-expanded]'
const MAX_SESSIONS = 5
const MAX_REPLIES = 32
const MAX_CANDIDATES = 64
const MIN_HEIGHT = 300

export function createConversationLayout({ document, window, getSessions }) {
  const recent = new Map()
  let operation, flow, sessions, timer, unsubscribe
  let resize, changes, typography, columnWidth, operationWidth

  function drop(id) {
    const entry = recent.get(id)
    if (!entry) return
    entry.unsubscribe?.()
    if (entry.sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== entry.sheet)
    recent.delete(id)
  }

  function forget() {
    for (const id of recent.keys()) drop(id)
    schedule()
  }

  function onSessions() {
    if (!recent.size) return
    const { byId } = sessions.list.getSnapshot()
    for (const [id, entry] of recent) {
      if (!byId[id]) {
        drop(id)
        continue
      }
      if (!byId[id].retainedBy?.mainView) {
        // Removing these scoped rules before React detaches the previous view
        // would lay out its entire history just to navigate away from it.
        entry.unsubscribe?.()
        entry.unsubscribe = undefined
        entry.current = false
        continue
      }
      if (entry.current) continue
      const source = sessions.binding(id)?.eventSource
      // A retry can reuse a turn/step key. Compare immutable snapshots, without
      // retaining the session or materializing any of its event entries.
      if (!source?.subscribe || entry.snapshot.deref() !== source.getSnapshot()) {
        drop(id)
        continue
      }
      entry.current = true
      if (!entry.sheet) {
        entry.sheet = new window.CSSStyleSheet()
        entry.sheet.replaceSync(entry.css)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, entry.sheet]
      }
      entry.unsubscribe = source.subscribe(() => {
        drop(id)
        schedule()
      })
    }
  }

  function measure() {
    timer = undefined
    if (!flow?.isConnected || !operation.contains(flow)) return
    const id = flow.closest(MAIN)?.dataset.conversationSession
    // A skipped box may itself be using our fallback size. Never use it to
    // replace the original measurement, especially inside fit-content bubbles.
    if (!id || !sessions.list.getSnapshot().byId[id]?.retainedBy?.mainView) return
    const cached = recent.get(id)
    if (cached?.sheet) {
      recent.delete(id)
      recent.set(id, cached)
      return
    }
    const source = sessions.binding(id)?.eventSource
    const snapshot = source?.getSnapshot?.()
    if (!source?.subscribe || !snapshot || typeof snapshot !== 'object') return
    const rows = flow.querySelectorAll(ROW)
    const top = flow.closest('[data-conversation-scroll]').getBoundingClientRect().top
    const scope = `[data-prts-region="operation"] [data-conversation-variant="main"][data-conversation-session="${window.CSS.escape(id)}"] [data-chat-flow]`
    const rules = []
    const start = Math.max(0, rows.length - MAX_CANDIDATES)
    for (let i = rows.length - 1; i >= start && rules.length < MAX_REPLIES; i--) {
      const row = rows[i]
      const key = row.dataset.chatFlowKey
      if (!key || row.closest('[hidden], [data-turn-process-hidden], [data-chat-group-key]')) continue
      const bounds = row.getBoundingClientRect()
      if (bounds.bottom > top || bounds.height < MIN_HEIGHT) continue
      const sources = row.querySelectorAll('[data-text-interaction-source]')
      const text = sources[0]
      if (sources.length !== 1 || !text.matches(TEXT) || text.closest('[data-streaming]') || text.querySelector(UNSTABLE)) continue
      const box = text.getBoundingClientRect()
      if (box.bottom > top || box.height < MIN_HEIGHT || !box.width) continue
      const style = window.getComputedStyle(text)
      const height = box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)
      const width = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
      if (!(height > 0 && width > 0)) continue
      rules.push(`${scope} ${ROW}[data-chat-flow-key="${window.CSS.escape(key)}"] ${TEXT}`
        + `{content-visibility:auto;contain-intrinsic-size:auto ${width}px auto ${height}px}`)
    }
    recent.delete(id)
    if (!rules.length) return
    recent.set(id, { current: true, snapshot: new window.WeakRef(snapshot), css: rules.join('\n') })
    if (recent.size > MAX_SESSIONS) drop(recent.keys().next().value)
  }

  function schedule() {
    window.clearTimeout(timer)
    // Keep geometry reads out of navigation, resize drags and streaming bursts.
    if (flow) timer = window.setTimeout(measure, 180)
  }

  function bindFlow() {
    const next = operation.querySelector(FLOW)
    if (flow === next) return
    if (flow) resize.unobserve(flow)
    flow = next
    if (flow) resize.observe(flow)
    schedule()
  }

  function onResize(entries) {
    let changed = false
    for (const { target, contentRect: { width } } of entries) {
      if (target === operation) {
        if (operationWidth !== undefined && operationWidth !== width) changed = true
        operationWidth = width
      } else if (target === flow) {
        if (columnWidth !== undefined && columnWidth !== width) changed = true
        columnWidth = width
      }
    }
    if (changed) forget()
    else schedule()
  }

  function onChanges(records) {
    if (!flow?.isConnected || !operation.contains(flow)) bindFlow()
    for (const record of records) {
      if (record.attributeName === 'data-conversation-session') {
        bindFlow()
        schedule()
      } else if (record.attributeName === 'data-code-wrap' || record.attributeName === 'data-streaming') {
        const row = record.target.closest(ROW)
        if (row && flow?.contains(row)) {
          drop(flow.closest(MAIN)?.dataset.conversationSession)
          schedule()
        }
      }
    }
  }

  function dispose() {
    unsubscribe?.()
    unsubscribe = undefined
    for (const id of recent.keys()) drop(id)
    if (!operation) return
    resize.disconnect()
    changes.disconnect()
    typography.disconnect()
    document.fonts?.removeEventListener('loadingdone', forget)
    window.removeEventListener('resize', forget)
    window.clearTimeout(timer)
    operation = flow = sessions = columnWidth = operationWidth = undefined
  }

  return {
    start() {
      const root = document?.querySelector('[data-prts-region="operation"]')
      if (!root || root === operation || !window?.ResizeObserver || !window.MutationObserver
        || !window.WeakRef || !window.CSS?.escape || !window.CSSStyleSheet?.prototype.replaceSync
        || !document.adoptedStyleSheets || !window.CSS.supports('content-visibility', 'auto')
        || !window.CSS.supports('contain-intrinsic-size', 'auto 1px auto 1px')) return
      dispose()
      sessions = getSessions()
      if (!sessions?.list?.subscribe || !sessions.list.getSnapshot || !sessions.binding) return
      operation = root
      unsubscribe = sessions.list.subscribe(onSessions)
      resize = new window.ResizeObserver(onResize)
      resize.observe(operation)
      changes = new window.MutationObserver(onChanges)
      changes.observe(operation, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['data-conversation-session', 'data-code-wrap', 'data-streaming'] })
      typography = new window.MutationObserver(forget)
      typography.observe(document.documentElement, { attributes: true,
        attributeFilter: ['lang', 'data-prts-conversation-style', 'data-prts-cursor', 'data-prts-baker-individual-avatars'] })
      typography.observe(document.body, { attributes: true, attributeFilter: ['style'] })
      document.fonts?.addEventListener('loadingdone', forget)
      window.addEventListener('resize', forget)
      bindFlow()
    },
    dispose,
  }
}
