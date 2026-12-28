// DSH restores the reading position in a layout effect, before DOM observers
// can run. Reuse actual content boxes after that first layout and on return.
// The browser still lays out visible and searched text.
const MAIN = '[data-conversation-variant="main"][data-conversation-session]'
const FLOW = MAIN + ' [data-conversation-scroll] [data-chat-flow]'
// DSH marks a closing row before reading its height. Keep its measured text
// skippable through those reads, until DSH commits the actual hidden attribute.
const ROW = '[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]:not([hidden])'
const TEXT = '[data-text-interaction-source]:only-child'
const UNSTABLE = 'img, video, audio, iframe, canvas, details, [data-code-wrap="false"], [aria-expanded]'
const MAX_SESSIONS = 5
const MAX_WIDTHS = 2
const MAX_REPLIES = 32
const MAX_CANDIDATES = 64
const MAX_PAGE_ENTRIES = 1024
const MIN_HEIGHT = 300
const STEP_EVENTS = new Set([
  'assistant/live-chunk', 'assistant/message', 'assistant/attempt', 'llm/retry', 'llm/retry-started',
  'step/start', 'step/end', 'tool/call', 'tool/result', 'developer/message', 'system/message',
])

function stylesheet(size) {
  return Array.from(size.rules.values(), rule => rule.css).join('\n')
}

function follows(turn, step, last) {
  return turn > last.turn || (turn === last.turn && step > last.step)
}

// Recompute the high-water mark only when the bounded set of rules changes.
// Unknown coordinates sort last so they always take the conservative path.
function latestReply(sizes) {
  let last
  for (const size of sizes) {
    for (const rule of size.rules.values()) {
      if (!last || follows(rule.turn, rule.step, last)) last = rule
    }
  }
  return last
}

function matchesSource(entry, source, snapshot) {
  return source && entry.source.deref() === source && snapshot && (entry.snapshot
    ? entry.snapshot.deref() === snapshot
    : entry.revision === snapshot.revision)
}

export function createConversationLayout({ document, window, getSessions }) {
  const recent = new Map()
  // DSH's unsubscribe closure holds the feed and its entire history. Keep it
  // reachable only as long as DSH itself keeps that feed alive.
  const subscriptions = new WeakMap()
  let operation, flow, sessions, timer, unsubscribe, pendingScroll
  let resize, changes, typography, columnWidth, operationWidth
  let awaitingLayout = false

  function drop(id) {
    const entry = recent.get(id)
    if (!entry) return
    const source = entry.source.deref()
    subscriptions.get(source)?.()
    subscriptions.delete(source)
    if (entry.sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== entry.sheet)
    recent.delete(id)
  }

  function forget() {
    awaitingLayout = false
    for (const id of recent.keys()) drop(id)
    schedule()
  }

  // A session can first render at the previous pane width, then settle at
  // another one. Reuse only exact observations, never interpolate during a drag.
  function matchWidth(entry) {
    return entry.sizes.find(size => size.operation === operationWidth && size.column === columnWidth)
  }

  function applyWidth(entry) {
    const size = matchWidth(entry)
    if (!size) {
      if (entry.sheet && !entry.sheet.disabled) entry.sheet.disabled = true
      return
    }
    if (!entry.sheet) {
      entry.sheet = new window.CSSStyleSheet()
      entry.sheet.replaceSync(stylesheet(size))
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, entry.sheet]
    } else {
      if (entry.applied !== size) entry.sheet.replaceSync(stylesheet(size))
      if (entry.sheet.disabled) entry.sheet.disabled = false
    }
    entry.applied = size
  }

  function removeRules(id, entry, affected) {
    let changed = false
    for (const size of entry.sizes) {
      const count = size.rules.size
      for (const [key, rule] of size.rules) {
        if (affected(rule, key)) size.rules.delete(key)
      }
      if (size.rules.size === count) continue
      changed = true
      if (entry.applied === size) entry.sheet.replaceSync(stylesheet(size))
      size.refresh = true
    }
    if (!changed) return
    entry.sizes = entry.sizes.filter(size => size.rules.size)
    if (!entry.sizes.length) drop(id)
    else entry.last = latestReply(entry.sizes)
  }

  function acceptEvent(id, entry, event) {
    const type = event?.type
    if (type === 'user/message' || type === 'request/header') return true
    const boundary = type === 'turn/start' || type === 'turn/end'
    if (!boundary && !STEP_EVENTS.has(type)) return false
    const { turn, step } = event.data ?? {}
    if (!Number.isSafeInteger(turn) || turn < 0 || (!boundary && (!Number.isSafeInteger(step) || step < 0))) return false
    // The usual live chunk is newer than every measured reply. It needs no
    // DOM work, history materialization, stylesheet changes or debounce timer.
    if (!follows(turn, boundary ? -1 : step, entry.last)) {
      removeRules(id, entry, rule => rule.turn === Infinity || (rule.turn === turn
        && (boundary || rule.step === Infinity || rule.step === step)))
    }
    if (type === 'turn/end' || type === 'assistant/message') {
      for (const size of entry.sizes) size.refresh = true
      if (entry.current) schedule()
    }
    return true
  }

  function acceptChange(id, entry, snapshot, previous) {
    // Each delta covers exactly one revision. A later append cannot vouch for
    // an unseen retry or history replacement with the same turn/step keys.
    if (!Number.isSafeInteger(entry.revision) || snapshot?.revision !== entry.revision + 1) return false
    const change = snapshot.change
    if (change?.kind === 'append' && Array.isArray(change.entries) && change.entries.length) {
      for (const item of change.entries) {
        if (!acceptEvent(id, entry, item?.event)) return false
      }
    } else if (change?.kind === 'replace' && snapshot.hasMore === true) {
      // DSH bufferOlder() materializes the old window, then publishes its
      // last page as a slice. Only reuse an exact, turn-aligned suffix.
      // Same keys or sequence numbers alone cannot rule out a rewrite.
      const tail = change.entries
      const start = tail?.[0]?.event
      const turn = start?.data?.turn
      if (!Array.isArray(tail) || tail.length > MAX_PAGE_ENTRIES || start?.type !== 'turn/start'
        || !Number.isSafeInteger(turn) || turn < 0) return false
      const old = previous.entries
      if (!Array.isArray(old) || old.length <= tail.length) return false
      const offset = old.length - tail.length
      for (let i = 0; i < tail.length; i++) {
        if (!tail[i] || tail[i] !== old[offset + i]) return false
      }
      removeRules(id, entry, rule => rule.turn < turn || rule.turn === Infinity)
    } else if (change?.kind === 'settle-assistant') {
      // Retiring transient chunks alone cannot change a measured, settled reply.
      if (change.entry && !acceptEvent(id, entry, change.entry.event)) return false
    } else return false
    entry.revision = snapshot.revision
    return true
  }

  function watch(id, source, snapshot) {
    const entry = {
      current: true, source: new window.WeakRef(source), sizes: [],
      revision: snapshot.revision,
      snapshot: Number.isSafeInteger(snapshot.revision) ? undefined : new window.WeakRef(snapshot),
    }
    subscriptions.set(source, source.subscribe(() => {
      // Keep the previous window with its source, never in the LRU. Ordinary
      // streaming updates only advance this reference without reading entries.
      if (recent.get(id) !== entry) return
      const previous = snapshot
      snapshot = source.getSnapshot()
      if (acceptChange(id, entry, snapshot, previous)) return
      drop(id)
      if (entry.current) schedule()
    }))
    return entry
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
        entry.current = false
        continue
      }
      if (entry.current) continue
      const source = sessions.binding(id)?.eventSource
      if (!matchesSource(entry, source, source?.getSnapshot?.())) {
        drop(id)
        continue
      }
      entry.current = true
      applyWidth(entry)
    }
  }

  function clearPendingScroll() {
    pendingScroll?.removeEventListener('scroll', schedule)
    pendingScroll = undefined
  }

  function measure(useNow = false) {
    timer = undefined
    clearPendingScroll()
    if (!flow?.isConnected || !operation.contains(flow)) return
    const id = flow.closest(MAIN)?.dataset.conversationSession
    // A skipped box may itself be using our fallback size. Never use it to
    // replace the original measurement, especially inside fit-content bubbles.
    if (!id || !sessions.list.getSnapshot().byId[id]?.retainedBy?.mainView) return
    if (!(operationWidth > 0 && columnWidth > 0)) return
    const source = sessions.binding(id)?.eventSource
    const snapshot = source?.getSnapshot?.()
    if (!source?.subscribe || !snapshot || typeof snapshot !== 'object') return
    let cached = recent.get(id)
    if (cached && !matchesSource(cached, source, snapshot)) {
      drop(id)
      cached = undefined
    }
    const previous = cached && matchWidth(cached)
    if (previous && !previous.refresh) {
      recent.delete(id)
      recent.set(id, cached)
      if (useNow) applyWidth(cached)
      return true
    }
    const rows = flow.querySelectorAll(ROW)
    const scroll = flow.closest('[data-conversation-scroll]')
    const top = scroll.getBoundingClientRect().top
    const scope = `[data-prts-region="operation"] [data-conversation-variant="main"][data-conversation-session="${window.CSS.escape(id)}"] [data-chat-flow]`
    const rules = new Map()
    let hasFoldableReply = false
    const start = Math.max(0, rows.length - MAX_CANDIDATES)
    for (let i = rows.length - 1; i >= start && rules.size < MAX_REPLIES; i--) {
      const row = rows[i]
      const key = row.dataset.chatFlowKey
      if (!key || row.closest('[hidden], [data-chat-group-key]')) continue
      const measured = previous?.rules.get(key)
      if (measured) {
        rules.set(key, measured)
        if (row.hasAttribute('data-turn-process-member')) hasFoldableReply = true
        continue
      }
      // Never take a new measurement from a box that is already closing.
      if (row.closest('[data-turn-process-hidden]')) continue
      const bounds = row.getBoundingClientRect()
      if (bounds.bottom > top || bounds.height < MIN_HEIGHT) continue
      const sources = row.querySelectorAll('[data-text-interaction-source]')
      const text = sources[0]
      if (sources.length !== 1 || !text.matches(TEXT)
        || text.closest('[data-streaming], [data-code-wrap="false"]') || text.querySelector(UNSTABLE)) continue
      const box = text.getBoundingClientRect()
      if (box.bottom > top || box.height < MIN_HEIGHT || !box.width) continue
      const style = window.getComputedStyle(text)
      const height = box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)
      const width = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
      if (!(height > 0 && width > 0)) continue
      if (row.hasAttribute('data-turn-process-member')) hasFoldableReply = true
      const turn = row.dataset.chatTurn ? Number(row.dataset.chatTurn) : NaN
      // DSH's assistant-step context key encodes turn:step. Unknown keys
      // fall back to invalidating the entire turn, or the row on any update.
      const parts = /^14:assistant-step(\d+):(\d+)$/.exec(key)
      rules.set(key, {
        turn: Number.isSafeInteger(turn) && turn >= 0 ? turn : Infinity,
        step: parts && Number(parts[1]) === turn ? Number(parts[2]) : Infinity,
        css: `${scope} ${ROW}[data-chat-flow-key="${window.CSS.escape(key)}"] ${TEXT}`
          + `{content-visibility:auto;contain-intrinsic-size:auto ${width}px auto ${height}px}`,
      })
    }
    if (!rules.size) {
      // A busy host can restore the reading position after our last timer.
      // Wait for that move without measuring on every scroll or polling.
      if (rows.length && scroll.scrollTop === 0 && scroll.scrollHeight > scroll.clientHeight) {
        pendingScroll = scroll
        scroll.addEventListener('scroll', schedule, { once: true, passive: true })
      }
      return
    }
    const entry = cached ?? watch(id, source, snapshot)
    if (previous) entry.sizes.splice(entry.sizes.indexOf(previous), 1)
    entry.sizes.unshift({ operation: operationWidth, column: columnWidth, rules })
    if (entry.sizes.length > MAX_WIDTHS) {
      const evicted = entry.sizes.pop()
      if (evicted === entry.applied) entry.applied = undefined
    }
    entry.last = latestReply(entry.sizes)
    recent.delete(id)
    recent.set(id, entry)
    // A conversation opened during streaming can finish and fold on the next
    // input without a revisit. Apply its settled sizes before that input.
    if (useNow || (previous && entry.applied === previous)
      || (hasFoldableReply && !flow.querySelector('[data-streaming]'))) applyWidth(entry)
    if (recent.size > MAX_SESSIONS) drop(recent.keys().next().value)
    return true
  }

  function schedule() {
    window.clearTimeout(timer)
    // Keep geometry reads out of navigation, resize drags and streaming bursts.
    timer = flow ? window.setTimeout(measure, 180) : undefined
  }

  function bindFlow() {
    const next = operation.querySelector(FLOW)
    if (flow === next) return
    clearPendingScroll()
    if (flow) resize.unobserve(flow)
    flow = next
    awaitingLayout = Boolean(flow)
    if (flow) resize.observe(flow)
    schedule()
  }

  function onResize(entries) {
    let changed = false
    let firstLayout = false
    for (const { target, contentRect: { width, height } } of entries) {
      if (target === operation) {
        if (operationWidth !== undefined && operationWidth !== width) changed = true
        operationWidth = width
      } else if (target === flow) {
        if (columnWidth !== undefined && columnWidth !== width) changed = true
        columnWidth = width
        firstLayout = awaitingLayout && width > 0 && height >= MIN_HEIGHT
      }
    }
    if (changed) {
      const entry = recent.get(flow?.closest(MAIN)?.dataset.conversationSession)
      if (entry?.current) applyWidth(entry)
      awaitingLayout = false
      schedule()
      return
    }
    if (firstLayout) {
      // The loading hint can precede the history. Use the first populated
      // layout before the turn navigator's next update restyles the transcript.
      awaitingLayout = false
      window.clearTimeout(timer)
      // Capture settled siblings even if the live tail never pauses for 180ms.
      if (measure(!flow.querySelector('[data-streaming]'))) return
    }
    // A live tail can grow on every frame. Height-only notifications must
    // not postpone the measurement scheduled after a column width change.
    if (timer === undefined) schedule()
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
          const id = flow.closest(MAIN)?.dataset.conversationSession
          const entry = recent.get(id)
          if (entry) {
            removeRules(id, entry, (_, key) => key === row.dataset.chatFlowKey)
            for (const size of entry.sizes) size.refresh = true
          }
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
    clearPendingScroll()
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
