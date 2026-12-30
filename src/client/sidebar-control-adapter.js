import { createWorkspaceOrganizer } from './workspace-organizer.js'
import { setText } from './set-text.js'
import { createRunningMarker, createSessionStatusSignal } from './session-status-markers.js'
import { createSessionCardReveal } from './session-card-reveal.js'
import { deferSessionTime, queueSessionPin, queueSessionUnpin, raiseMovingPin } from './session-pin.js'
import { createSessionSummaryPreview, previewInteractionKind, scrollSummaryTitle } from './session-summary-preview.js'
import { ensureFacilityGraphic, ensureFacilityTextureDefs, ensurePickupBars, ensureSessionLifeline, renderFacilityGraphic } from './facility-vector.js'
import { createSessionLifelineAnimator } from './session-lifeline.js'

const OWNED_ATTRIBUTES = [
  'data-prts-row-title',
  'data-prts-workspace-disclosure',
  'data-prts-workspace-icon',
  'data-prts-row-menu-open',
  'data-prts-workspace-row',
  'data-prts-workspace-actions',
  'data-prts-workspace-menu-anchor',
  'data-prts-workspace-menu',
  'data-prts-workspace-create',
  'data-prts-session-row',
  'data-prts-session-touch',
  'data-prts-session-actions',
  'data-prts-session-quick-actions',
  'data-prts-session-menu-anchor',
  'data-prts-session-menu',
  'data-prts-session-time',
  'data-prts-session-resting',
  'data-prts-session-pin',
  'data-prts-pin-pending',
  'data-prts-pin-moving',
  'data-prts-menu-closing',
  'data-prts-session-state',
  'data-prts-running-surface',
  'data-prts-selection-target',
  'data-prts-session-summary-header',
  'data-prts-session-summary-label',
  'data-prts-facility-face',
  'data-prts-facility-spine',
  'data-prts-facility-vector',
  'data-prts-facility-size',
  'data-prts-facility-texture',
  'data-prts-spine-vector',
]

const SESSION_STATES = Object.freeze(['warning', 'ongoing', 'error', 'done'])
// Match the gap DSH uses to group wheel events into one gesture.
const SCROLL_IDLE_MS = 100
const PICKUP_IDLE_MS = 3000
const SESSION_PIN = '[class*="_pinIndicator"], [aria-label="Pinned"]'
const FIRST_PAINT_CONTENT = `div[role="treeitem"]:not([data-prts-session-row]):not([data-prts-workspace-row]), ${SESSION_PIN}`
const LEAVING_PIN = '[data-prts-pin-pending="held"], [data-prts-pin-pending="leaving"]'
const SUMMARY_LABELS = Object.freeze({
  warning: '等待处理的会话',
  ongoing: '运行中的会话',
  error: '失败未查看',
  done: '完成未查看',
})
const PENDING_LABELS = Object.freeze({
  approval: '待授权',
  permission: '待授权',
  notice: '待查看',
  'plan-review': '待审阅',
  question: '待回答',
})

function snapshotOf(source) {
  try {
    return source?.getSnapshot?.()
  } catch {
    return undefined
  }
}

function nativeSessionState(row) {
  for (const state of SESSION_STATES) {
    if (row.querySelector(`[data-state="${state}"]:not([data-prts-owned-session-status])`)) return state
  }
  return undefined
}

function resolveSectionHeader(root) {
  const nativeHeader = root?.querySelector('[data-sidebar-workspace-header]')
  if (nativeHeader) {
    // In rail mode DSH removes the text label but keeps the header and a
    // picker mount. Neither that span nor our own summary is a title.
    for (const child of nativeHeader.children) {
      if (child.tagName !== 'SPAN' || child.hasAttribute('data-prts-session-summary')) continue
      if (child.firstChild?.nodeType === 3 && child.firstChild.data.trim()) {
        return { header: nativeHeader, label: child, native: true }
      }
    }
    return { header: nativeHeader, native: true }
  }
  const tree = root?.querySelector?.('[role="tree"]')
  if (!tree) return {}
  for (const candidate of root.querySelectorAll('div')) {
    if (candidate.contains(tree)) continue
    const label = Array.from(candidate.children).find(child => (
      child.tagName === 'SPAN'
      && child.textContent.trim()
      && !child.querySelector('button, input')
    ))
    if (!label || candidate.querySelectorAll('button').length < 1) continue
    return { header: candidate, label }
  }
  return {}
}

// DSH republishes the list during streaming. Keep the unchanged prefix and
// allocate a new result only when a visible item or its position changes.
function visibleSessionSummaries(list, archivedIds, statuses, previous) {
  if (!list?.byId) return previous.length ? [] : previous
  const archived = new Set(archivedIds)
  const ids = Array.isArray(list.ids) ? list.ids : Object.keys(list.byId)
  let next, count = 0
  for (const id of ids) {
    const summary = list.byId[id]
    if (!summary || summary.blank || summary.origin === 'subagent' || summary.origin === 'side' || archived.has(id)) continue
    const status = statuses?.get?.(id)
    const pendingLabel = PENDING_LABELS[previewInteractionKind(status?.pendingInteraction)]
    const runningSubagent = list.projectionsBySession?.[id]?.values?.subagentCatalog?.some(child =>
      (statuses?.get?.(child.id)?.running ?? list.byId[child.id]?.running) === true)
    const running = status?.running ?? summary.running
    const unread = status ? status.completionUnread === true : summary.completed === true
    if (!pendingLabel && !running && !runningSubagent && !unread) continue
    const title = summary.displayTitle || id
    const unreadState = status?.completionFailed === true ? 'error' : 'done'
    const active = pendingLabel || running || runningSubagent
    const state = pendingLabel ? 'warning' : active ? 'ongoing' : unreadState
    let statusLabel
    if (active && (pendingLabel || runningSubagent || unread)) {
      statusLabel = [pendingLabel, runningSubagent ? '子智能体运行中' : undefined, unread ? SUMMARY_LABELS[unreadState] : undefined]
        .filter(Boolean).join(' · ')
    } else if (state === 'error') statusLabel = SUMMARY_LABELS.error
    const prior = previous[count]
    if (prior?.id === id && prior.title === title && prior.state === state && prior.statusLabel === statusLabel) {
      next?.push(prior)
    } else {
      next ??= previous.slice(0, count)
      next.push({ id, title, state, statusLabel })
    }
    count++
  }
  return next ?? (count === previous.length ? previous : previous.slice(0, count))
}

function setSidebarAttribute(node, attribute, value) {
  if (node.getAttribute(attribute) !== value) node.setAttribute(attribute, value)
}

function rowSessionId(row) {
  return row.getAttribute('data-session-id') || row.getAttribute('data-row-key')?.replace(/^session:/, '')
}

// The offscreen drag image is outside the tree's CSS counter scope. Resolve
// just the dragged row's ordinal, once, without numbering the live list.
function draggedSessionNumber(row) {
  const scope = '[role="tree"], [role="group"]'
  const group = row.closest(scope)
  let number = 0
  for (const item of group?.querySelectorAll('[data-prts-workspace-row], [data-prts-session-row]') ?? []) {
    if (item.closest(scope) !== group) continue
    number = item.hasAttribute('data-prts-workspace-row') ? 0 : number + 1
    if (item === row) return number
  }
}

function prepareRowDrag(event) {
  const row = event.target.closest?.('[data-prts-session-row], [data-prts-workspace-row]')
  if (!row || !row.closest('[data-slot="sidebar.workspaces"]')) return
  // DSH appends an inert copy to body before dragstart bubbles to document.
  const copy = row.ownerDocument.querySelector('body > [inert][aria-hidden="true"] > :is([data-prts-session-row], [data-prts-workspace-row]):not([data-row-key])')
  if (!copy) return
  copy.parentElement.style.background = 'transparent'
  copy.style.width = '100%'
  copy.style.margin = '0'
  copy.removeAttribute('data-prts-selection-target')
  copy.removeAttribute('data-prts-row-hover')
  copy.removeAttribute('data-prts-pickup-ready')
  const number = row.hasAttribute('data-prts-session-row') && draggedSessionNumber(row)
  if (number) copy.style.counterSet = `prts-session ${number}`
  const title = copy.querySelector('[data-prts-row-title]')
  title?.removeAttribute('data-marquee')
  for (const node of copy.querySelectorAll('[data-prts-session-actions], [data-prts-workspace-actions], [data-prts-session-time], [data-prts-session-resonance], [data-prts-session-lifeline]')) node.remove()
  if (title && !copy.querySelector('[data-prts-session-pin]')) {
    copy.querySelector('[data-prts-session-resting]')?.remove()
    title.style.marginRight = 'var(--prts-row-end-reserve)'
  }
}

function sessionPressRow(event) {
  if (event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
    || event.target.closest?.('[data-prts-session-actions], button, a, input, textarea, select, [role="button"], [contenteditable]')) return
  return event.target.closest?.('[data-prts-session-row][aria-selected="false"]:not([aria-description], [aria-disabled="true"])')
}

function markSidebarNode(node, attribute, next) {
  if (!node) return
  setSidebarAttribute(node, attribute, '')
  next.add(node)
}

function resolveRowControls(row, kind) {
  const factory = row.querySelector(':scope > span > [data-slot-factory="contextMenu.button"]')
  const factoryMenu = factory?.querySelector('button[data-context-menu-trigger]')
  const menu = factoryMenu ?? row.querySelector(':scope > span > button[type="button"]:is([data-context-menu-trigger], [aria-haspopup="menu"])')
    ?? row.querySelector(':scope > span > span > button[type="button"]')
  const anchor = factoryMenu ? factory : menu?.parentElement?.parentElement === row ? menu : menu?.parentElement
  // Ungrouped workspaces have a create button but no management menu.
  const actions = anchor?.parentElement ?? (kind === 'workspace'
    ? Array.from(row.children).find(node => node.matches('span') && node.querySelector(':scope > button[type="button"]'))
    : undefined)
  if (actions?.parentElement !== row) return {}
  const create = kind === 'workspace'
    ? Array.from(actions.children).find(child => child !== anchor && child.matches('button[type="button"]'))
    : undefined
  const quickActions = kind === 'session'
    ? Array.from(actions.children).filter(child => child !== anchor && child.querySelector('button'))
    : []
  return { actions, anchor, create, menu, quickActions }
}

function isMenuOpenClass(token) {
  return /(?:^|_)menuOpen(?:_|$)/.test(token)
}

function isRowMenuOpen(row, menu) {
  return menu?.getAttribute('aria-expanded') === 'true'
    || Array.from(row.classList).some(token => isMenuOpenClass(token))
}

function resolveRowTitle(row, kind, actions) {
  const candidates = Array.from(row.querySelectorAll(':scope > span')).filter(node => (
    node !== actions
    && !node.hasAttribute('data-prts-row-projection')
    && node.getAttribute('aria-hidden') !== 'true'
    && !node.querySelector('button')
    && node.textContent.trim()
  ))
  if (kind === 'session') return candidates.find(node => node.matches('[class*="title"], [data-session-title]')) ?? candidates.at(-1)
  return candidates.find(node => node.matches('[class*="project"], [class*="workspace"], [data-workspace-title]')) ?? candidates.at(-1)
}

function resolveWorkspaceIcon(row, title, actions) {
  return Array.from(row.children).find(node => (
    node.tagName === 'SPAN'
    && node !== title
    && node !== actions
    && !node.hasAttribute('data-prts-facility-face')
    && !node.hasAttribute('data-prts-facility-spine')
    && !node.hasAttribute('data-prts-row-projection')
  ))
}

function resolveWorkspaceDisclosure(row, title, actions, icon) {
  return Array.from(row.children).find(node => (
    node.tagName === 'SPAN'
    && node !== title
    && node !== actions
    && node !== icon
    && !node.hasAttribute('data-prts-facility-face')
    && !node.hasAttribute('data-prts-facility-spine')
    && !node.hasAttribute('data-prts-row-projection')
    && !node.querySelector('button')
  ))
}

function resolveSessionTime(row, title, actions, pin) {
  const candidates = Array.from(row.querySelectorAll(':scope > span')).filter(node => (
    node !== title
    && node !== actions
    && node !== pin
    && !node.hasAttribute('data-prts-facility-face')
    && !node.hasAttribute('data-prts-row-projection')
    && !node.querySelector('button')
    && node.textContent.trim()
  ))
  return candidates.find(node => node.matches('[class*="time" i], time, [data-session-time]'))
    ?? candidates.filter(node => node.getAttribute('aria-hidden') !== 'true' && !node.querySelector('[data-state]')).at(-1)
}

function resolveSessionTrailing(row, title, actions) {
  const pin = row.querySelector(SESSION_PIN)
  const resting = Array.from(row.children).find(node => node !== title && node !== actions && node !== pin && (
    (pin && node.contains(pin))
    || Array.from(node.classList).some(token => token === 'rowResting' || token.endsWith('_rowResting'))
  ))
  const time = resting
    ? resting.querySelector('time, [data-session-time], [class*="_timestamp"], [class*="_time"]')
    : resolveSessionTime(row, title, actions, pin)
  return { pin, resting, time }
}

function ensureFacilityFace(document, row, kind, next) {
  let face = row.querySelector(':scope > [data-prts-facility-face]')
  if (!face) {
    face = document.createElement('span')
    face.setAttribute('data-prts-owned-facility', '')
    row.insertBefore(face, row.firstChild)
  }
  setSidebarAttribute(face, 'data-prts-facility-face', kind)
  setSidebarAttribute(face, 'data-prts-facility-texture', kind === 'workspace' ? 'silhouette' : 'pickup')
  setSidebarAttribute(face, 'aria-hidden', 'true')
  next.add(face)
  return face
}

function ensureFacilitySpine(document, row, kind, next) {
  let spine = row.querySelector(':scope > [data-prts-facility-spine]')
  if (!spine) {
    spine = document.createElement('span')
    spine.setAttribute('data-prts-owned-facility-spine', '')
    row.insertBefore(spine, row.firstChild)
  }
  setSidebarAttribute(spine, 'data-prts-facility-spine', kind)
  setSidebarAttribute(spine, 'aria-hidden', 'true')
  next.add(spine)
  return spine
}


export function createSidebarControlAdapter({ document, window, sessions, workspaces, getSessionStatus, getUiWorkspace, getUiConversation, getSessions, getWorkspaces, getWorkspaceView, getContextMenus, onPreviewVisibilityChange }) {
  let previewPreferences = {}
  let adapterActive = false, sourceRetryTimer
  let contextMenuSource, activeMenuKey
  let stopContextMenu = () => {}
  const menuRows = new Map()
  const menuRowsByKey = new Map()
  function contextMenuKey() {
    const target = contextMenuSource?.getSnapshot()
    const id = target?.kind === 'session' ? target.value?.sessionId
      : target?.kind === 'workspace' ? target.value?.workspaceId : undefined
    return id === undefined || id === null ? undefined : target.kind + ':' + id
  }
  function syncRowMenu(row, menu) {
    const key = row.getAttribute('data-row-key')
    const open = contextMenuSource && key ? Boolean(menu) && key === activeMenuKey : isRowMenuOpen(row, menu)
    if (row.hasAttribute('data-prts-row-menu-open') === open) return
    if (!open) deferSessionTime(row)
    row.toggleAttribute('data-prts-row-menu-open', open)
    lifelineAnimator.refreshMotion()
  }
  function onContextMenuChange() {
    const previous = activeMenuKey
    activeMenuKey = contextMenuKey()
    if (previous === activeMenuKey) return
    for (const key of new Set([previous, activeMenuKey])) {
      for (const row of menuRowsByKey.get(key) ?? []) syncRowMenu(row, menuRows.get(row))
    }
  }
  function syncContextMenuSource() {
    const source = getContextMenus?.()?.active
    const next = typeof source?.getSnapshot === 'function' && typeof source?.subscribe === 'function' ? source : undefined
    if (next === contextMenuSource) return
    stopContextMenu()
    contextMenuSource = next
    activeMenuKey = contextMenuKey()
    stopContextMenu = next?.subscribe(onContextMenuChange) ?? (() => {})
    for (const [row, menu] of menuRows) syncRowMenu(row, menu)
  }
  function trackRowMenu(row, menu) {
    menuRows.set(row, menu)
    const key = row.getAttribute('data-row-key')
    if (key) {
      if (!menuRowsByKey.has(key)) menuRowsByKey.set(key, new Set())
      menuRowsByKey.get(key).add(row)
    }
    syncRowMenu(row, menu)
  }
  let observer
  let resizeObserver
  let resizeFrame
  let scanFrame
  let stopSessionList = () => {}
  let stopWorkspaceList = () => {}
  let stopSessionStatus = () => {}
  let sessionStatus
  let statusSourcesStarted = false
  let summaryRoot
  let summarySignature = ''
  let summaryInputs, sourceSummaries = []
  let heldPreviewState
  let hoveredSummary, summaryLeaveTimer
  let summaryDismissed = false, pointerLeftSummary = false
  function resumeSummaryHover(event) {
    if (!summaryDismissed) return
    const trigger = event.target.closest?.('[data-prts-session-summary-trigger]')
    if (!trigger || !summaryRoot?.contains(trigger)) { pointerLeftSummary = true; return }
    if (!pointerLeftSummary) return
    summaryDismissed = false
    summaryRoot.removeAttribute('data-prts-summary-dismissed')
    document.removeEventListener('pointermove', resumeSummaryHover)
    keepSummaryHover(trigger.closest('[data-prts-session-summary-group]'))
  }
  function closeNavigationPreview(outsideSummary = false) {
    heldPreviewState = undefined
    preview.stop()
    clearSummaryHover()
    summaryDismissed = true
    pointerLeftSummary = outsideSummary
    summaryRoot?.setAttribute('data-prts-summary-dismissed', '')
    for (const group of summaryRoot?.querySelectorAll('[data-prts-session-summary-group]') ?? []) group.removeAttribute('data-prts-preview-open')
    document.addEventListener('pointermove', resumeSummaryHover)
  }
  function clearSummaryHover() {
    window.clearTimeout(summaryLeaveTimer)
    hoveredSummary?.removeAttribute('data-prts-summary-hover-open')
    hoveredSummary?.removeAttribute('data-prts-summary-instant')
    hoveredSummary = undefined
  }
  function keepSummaryHover(group) {
    if (summaryDismissed) return
    window.clearTimeout(summaryLeaveTimer)
    if (!hoveredSummary) group.removeAttribute('data-prts-summary-instant')
    if (hoveredSummary && hoveredSummary !== group) {
      hoveredSummary.setAttribute('data-prts-summary-instant', '')
      hoveredSummary.removeAttribute('data-prts-summary-hover-open')
      group.setAttribute('data-prts-summary-instant', '')
    }
    hoveredSummary = group
    group.setAttribute('data-prts-summary-hover-open', '')
  }
  function dismissHeldPreview(event) {
    if (!heldPreviewState || (event?.type === 'keydown' && event.key !== 'Escape')) return
    if (event?.type === 'pointerdown' && (summaryRoot?.contains(event.target) || event.target.closest?.('[data-prts-summary-reply]'))) return
    heldPreviewState = undefined
    queueScan()
  }
  function enterPreviewState(state) {
    if (heldPreviewState && heldPreviewState !== state) { heldPreviewState = undefined; queueScan() }
    preview.enterState(state)
  }
  const preview = createSessionSummaryPreview({
    document, window, sessions, getUiConversation, getSessions, getSessionStatus, openSession,
    getPreviewPreferences: () => previewPreferences,
    onVisibilityChange: onPreviewVisibilityChange,
    onPreviewClosed: () => { if (statusSourcesStarted) queueScan() },
    onAnswerSubmitted: state => { heldPreviewState = state; queueScan() },
  })
  const stopTitles = new Map()
  const summaryGroups = new Map()
  function clearSummaryEffects() { clearSummaryHover(); preview.stop(false); for (const entry of summaryGroups.values()) entry.dispose(); for (const stop of stopTitles.values()) stop(); stopTitles.clear(); summaryGroups.clear() }
  let rowCache = new Map()
  let owned = new Set()
  let sessionPins = new Map()
  let vectorOwners = new Set()
  const dirtyVectors = new Map()
  const vectorSizes = new WeakMap()
  const lifelineAnimator = createSessionLifelineAnimator({ document, window })

  const organizer = createWorkspaceOrganizer({
    document, window, getView: getWorkspaceView, queueScan,
    dismissPreview() { if (hoveredSummary || preview.isOpen()) closeNavigationPreview(true) },
    getSources: () => ({
      list: snapshotOf(sessions?.list), workspace: snapshotOf(workspaces?.list), statuses: snapshotOf(sessionStatus),
    }),
  })
  let subscribedSessions, subscribedWorkspaces
  function disconnectSummarySources() {
    statusSourcesStarted = false
    summaryInputs = undefined
    sourceSummaries = []
    window.clearTimeout(sourceRetryTimer)
    sourceRetryTimer = undefined
    stopSessionList()
    stopWorkspaceList()
    stopSessionStatus()
    stopSessionList = stopWorkspaceList = stopSessionStatus = () => {}
    subscribedSessions = subscribedWorkspaces = sessionStatus = undefined
    if (getSessions) sessions = undefined
    if (getWorkspaces) workspaces = undefined
    cancelReveal()
    cancelPendingNavigation()
    clearSelectionTarget()
    heldPreviewState = undefined
    summaryDismissed = false
    document?.removeEventListener('pointermove', resumeSummaryHover)
    document?.removeEventListener('pointerdown', dismissHeldPreview)
    document?.removeEventListener('keydown', dismissHeldPreview)
    preview.stop()
  }
  function syncSummarySources() {
    if (previewPreferences.sessionPreview === false && !organizer.enabled) {
      if (statusSourcesStarted) disconnectSummarySources()
      return
    }
    if (!statusSourcesStarted) {
      statusSourcesStarted = true
      document.addEventListener('pointerdown', dismissHeldPreview)
      document.addEventListener('keydown', dismissHeldPreview)
    }
    connectSummarySources()
    connectSessionStatus()
    const waiting = (getSessions && !subscribedSessions) || (getWorkspaces && !subscribedWorkspaces)
      || (getSessionStatus && !sessionStatus)
    if (waiting && sourceRetryTimer === undefined) {
      sourceRetryTimer = window.setTimeout(retrySummarySources, 250)
    } else if (!waiting) {
      window.clearTimeout(sourceRetryTimer)
      sourceRetryTimer = undefined
    }
  }
  function retrySummarySources() {
    sourceRetryTimer = undefined
    // An optional host service may stay absent. Probe the stores without
    // walking the whole sidebar every 250 ms while nothing has changed.
    const previousSessions = subscribedSessions
    const previousWorkspaces = subscribedWorkspaces
    const previousStatus = sessionStatus
    syncSummarySources()
    if (previousSessions !== subscribedSessions || previousWorkspaces !== subscribedWorkspaces
      || previousStatus !== sessionStatus) queueScan()
  }
  function readSummaries() {
    if (previewPreferences.sessionPreview === false) return sourceSummaries
    const list = snapshotOf(sessions?.list)
    const archived = snapshotOf(workspaces?.list)?.archivedSessionIds
    const statuses = snapshotOf(sessionStatus)
    // DOM-only scans and notifications sharing the same immutable inputs
    // need no second walk through the account's session history.
    if (summaryInputs && summaryInputs.byId === list?.byId && summaryInputs.ids === list?.ids
      && summaryInputs.projections === list?.projectionsBySession && summaryInputs.archived === archived
      && summaryInputs.statuses === statuses) return sourceSummaries
    summaryInputs = { byId: list?.byId, ids: list?.ids, projections: list?.projectionsBySession, archived, statuses }
    sourceSummaries = visibleSessionSummaries(list, archived, statuses, sourceSummaries)
    return sourceSummaries
  }
  function onSummarySourceChange() {
    organizer.changed()
    const previous = sourceSummaries
    if (readSummaries() !== previous || pendingReveal) queueScan()
  }
  function connectSummarySources() {
    if (getSessions) sessions = getSessions()
    if (getWorkspaces) workspaces = getWorkspaces()
    if (subscribedSessions !== sessions?.list) {
      stopSessionList()
      subscribedSessions = sessions?.list
      stopSessionList = subscribedSessions?.subscribe?.(onSummarySourceChange) ?? (() => {})
    }
    if (subscribedWorkspaces !== workspaces?.list) {
      stopWorkspaceList()
      subscribedWorkspaces = workspaces?.list
      stopWorkspaceList = subscribedWorkspaces?.subscribe?.(onSummarySourceChange) ?? (() => {})
    }
  }
  function connectSessionStatus() {
    const source = getSessionStatus?.()
    if (source === sessionStatus) return
    stopSessionStatus()
    sessionStatus = source
    stopSessionStatus = source?.subscribe?.(onSummarySourceChange) ?? (() => {})
  }

  let selectionTarget, selectionTargetTimer, cardPress
  function clearSelectionTarget() {
    if (!selectionTarget) return
    if (cardPress) {
      cardPress.listeners.abort()
      window.cancelAnimationFrame(cardPress.frame)
      window.clearTimeout(cardPress.delivery)
      cardPress = undefined
    }
    selectionTarget = undefined
    window.clearTimeout(selectionTargetTimer)
    document?.removeEventListener('pointerdown', interruptSelectionTarget, true)
    queueScan()
  }
  function interruptSelectionTarget(event) {
    if (event.target.closest?.('[data-prts-session-row]')) {
      cancelPendingNavigation()
      cancelReveal()
      clearSelectionTarget()
    }
  }
  function setSelectionTarget(id, press) {
    clearSelectionTarget()
    selectionTarget = id
    cardPress = press
    selectionTargetTimer = window.setTimeout(clearSelectionTarget, 4000)
    document.addEventListener('pointerdown', interruptSelectionTarget, true)
    if (press) syncSelection(pickupRoot)
    else queueScan()
  }

  function syncSelection(root) {
    let active
    const rows = selectionTarget ? '[data-prts-session-row]' : '[data-prts-session-row]:is([aria-selected="true"], [data-prts-selection-target])'
    for (const row of root?.querySelectorAll(rows) ?? []) {
      const current = row.getAttribute('aria-selected') === 'true'
      const selected = selectionTarget ? rowSessionId(row) === selectionTarget : current
      if (selectionTarget && (selected || current)) setSidebarAttribute(row, 'data-prts-selection-target', String(selected))
      else row.removeAttribute('data-prts-selection-target')
      if (!selected) continue
      ensurePickupBars(row.querySelector('[data-prts-session-pickup]'))
      ensureSessionLifeline(row.querySelector('[data-prts-session-lifeline]'))
      if (!active || row === cardPress?.row) active = row
    }
    lifelineAnimator.setTarget(active, active?.querySelector('[data-prts-session-lifeline]'))
  }

  function beginCardPress(event) {
    const row = sessionPressRow(event)
    const id = row && rowSessionId(row)
    if (!id || event.isPrimary === false) return
    // Only change the theme's visuals. DSH owns aria-selected and opens on click.
    const press = { row, listeners: new window.AbortController() }
    setSelectionTarget(id, press)
    const { signal } = press.listeners
    const capture = { capture: true, signal }
    window.addEventListener('blur', clearSelectionTarget, { signal })
    document.addEventListener('dragstart', clearSelectionTarget, capture)
    document.addEventListener('pointercancel', clearSelectionTarget, capture)
    document.addEventListener('pointerup', up => {
      if (up.pointerId !== event.pointerId) return
      if (!row.contains(up.target)) return clearSelectionTarget()
      // A release need not produce a click (e.g. a cancelled native drag).
      window.clearTimeout(selectionTargetTimer)
      selectionTargetTimer = window.setTimeout(clearSelectionTarget, 0)
    }, capture)
    pickupRoot.addEventListener('click', click => {
      if (sessionPressRow(click) !== row || rowSessionId(row) !== id) return clearSelectionTarget()
      press.listeners.abort()
      window.clearTimeout(selectionTargetTimer)
      selectionTargetTimer = window.setTimeout(clearSelectionTarget, 1000)
      if (press.painted || !click.isTrusted || click.detail !== 1) return
      // A very fast click can run the entire synchronous conversation mount
      // before the first paint. Deliver it to the same row after that paint,
      // retaining DSH's archived-session guard and bubbling handlers.
      click.stopPropagation()
      press.click = click
    }, capture)
    press.frame = window.requestAnimationFrame(() => {
      press.painted = true
      if (!press.click) return
      // Run navigation as a task after paint. Mounting inside a second frame
      // callback also blocks that frame's layout and delays the conversation.
      press.delivery = window.setTimeout(() => {
        if (!row.isConnected || !pickupRoot.contains(row) || rowSessionId(row) !== id) return clearSelectionTarget()
        const target = press.click.target
        if (row.contains(target)) target.dispatchEvent(press.click)
        else row.click()
      }, 0)
    })
  }

  let pendingReveal, revealTimer
  let navigationFrame, navigationGeneration = 0
  function cancelPendingNavigation() {
    navigationGeneration++
    window.cancelAnimationFrame?.(navigationFrame)
  }
  function cancelReveal() {
    pendingReveal?.tracker?.cancel()
    pendingReveal = undefined
    window.clearTimeout(revealTimer)
    for (const type of ['wheel','touchmove','pointerdown','keydown']) document.removeEventListener(type, interruptReveal, true)
  }
  function interruptReveal(event) {
    if (!event.target?.closest?.('[data-prts-region="sessions"]')) return
    if (event.type === 'keydown' && !['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) return
    cancelPendingNavigation()
    cancelReveal()
    clearSelectionTarget()
  }
  function revealSessionCard(sessionId, onDone) {
    pendingReveal?.tracker?.interrupt()
    cancelReveal()
    pendingReveal = {sessionId, onDone}
    revealTimer = window.setTimeout(finishReveal, 4000)
    for (const type of ['wheel','touchmove','pointerdown','keydown']) document.addEventListener(type, interruptReveal, {capture:true, passive:true})
    const root = document?.querySelector?.('[data-prts-region="sessions"] [data-slot="sidebar.workspaces"]')
    syncSessionReveal(root)
    queueScan()
    return Boolean(pendingReveal?.expanding)
  }
  function finishReveal() {
    const onDone = pendingReveal?.onDone
    cancelReveal()
    onDone?.()
  }
  function syncSessionReveal(root) {
    if (!pendingReveal || !root) return
    const {sessionId} = pendingReveal
    const rows = Array.from(root.querySelectorAll('[data-row-key], [data-session-id]'))
    const row = rows.find(el => el.getAttribute('data-row-key') === `session:${sessionId}`
      || el.getAttribute('data-session-id') === sessionId)
    if (row) {
      if (!pendingReveal.tracker) {
        const request = pendingReveal
        request.tracker = createSessionCardReveal({window, root, sessionId, onStart: () => window.clearTimeout(revealTimer), onDone: () => {
          if (pendingReveal === request) finishReveal()
        }})
      }
      return
    }
    const items = snapshotOf(workspaces?.list)?.items ?? []
    const owner = items.find(item => item.sessionIds?.includes(sessionId))
    const key = owner?.workspaceId ?? ''
    const keyed = key => rows.find(el => el.getAttribute('data-row-key') === key)
    const group = keyed(`workspace:${key}`)
    if (group?.getAttribute('aria-expanded') === 'false') { pendingReveal.expanding = true; group.click(); return }
    if (!group && owner?.path) {
      // Nested workspaces may not mount until their visible ancestor is expanded.
      const path = value => value?.replace(/\\/g, '/').replace(/\/$/, '')
      const target = path(owner.path)
      const ancestors = items.filter(item => item !== owner && item.path && target.startsWith(path(item.path) + '/'))
        .sort((a,b) => b.path.length - a.path.length)
      for (const ancestor of ancestors) {
        const parent = keyed(`workspace:${ancestor.workspaceId}`)
        if (parent?.getAttribute('aria-expanded') === 'false') { pendingReveal.expanding = true; parent.click(); return }
      }
    }
    const overflow = keyed(`overflow:${key}`)
    if (overflow?.getAttribute('aria-expanded') === 'false') { pendingReveal.expanding = true; overflow.click() }
  }

  function openSession(sessionId) {
    closeNavigationPreview()
    cancelPendingNavigation()
    setSelectionTarget(sessionId)
    const generation = navigationGeneration
    const navigate = () => {
      if (generation !== navigationGeneration || !adapterActive) return
      try {
        const uiWorkspace = getUiWorkspace?.()
        if (typeof uiWorkspace?.openSession === 'function') {
          uiWorkspace.openSession(sessionId)
          return
        }
        if (typeof sessions?.open === 'function') {
          sessions.open(sessionId)
          return
        }
      } catch {}
      const row = Array.from(document.querySelectorAll('[data-prts-session-row]')).find(candidate => (
        candidate.getAttribute('data-row-key') === `session:${sessionId}`
        || candidate.getAttribute('data-session-id') === sessionId
        || candidate.querySelector('[data-prts-row-title]')?.textContent.trim() === sessionId
      ))
      if (row) row.click?.()
      else clearSelectionTarget()
    }
    // Finish sidebar motion first, then paint its final position before the host can block.
    revealSessionCard(sessionId, () => {
      if (generation !== navigationGeneration || !adapterActive) return
      setSelectionTarget(sessionId)
      navigationFrame = window.requestAnimationFrame(() => {
        if (generation !== navigationGeneration) return
        navigationFrame = window.requestAnimationFrame(navigate)
      })
    })
  }

  function buildSummaryGroup(state, label, items) {
    const group = document.createElement('span')
    group.setAttribute('data-prts-session-summary-group', state)
    const deferHoverClose = () => {
      window.clearTimeout(summaryLeaveTimer)
      summaryLeaveTimer = window.setTimeout(() => { if (hoveredSummary === group) clearSummaryHover() }, 350)
    }
    group.addEventListener('pointerenter', () => keepSummaryHover(group))
    group.addEventListener('pointerleave', deferHoverClose)

    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.setAttribute('data-prts-session-summary-trigger', state)
    trigger.setAttribute('aria-haspopup', 'menu')
    trigger.setAttribute('aria-label', `${label} ${items.length}`)
    trigger.append(createSessionStatusSignal(document, state))
    const count = document.createElement('span')
    count.setAttribute('data-prts-session-summary-count', '')
    setText(count, items.length)
    trigger.append(count)
    trigger.addEventListener('pointerenter', () => enterPreviewState(state))
    trigger.addEventListener('focus', () => {
      if (trigger.matches(':focus-visible')) {
        summaryDismissed = false
        summaryRoot?.removeAttribute('data-prts-summary-dismissed')
        document.removeEventListener('pointermove', resumeSummaryHover)
      }
      enterPreviewState(state)
    })

    const popover = document.createElement('span')
    popover.setAttribute('data-prts-session-summary-popover', state)
    popover.setAttribute('data-prts-preserve-popup-style', '')
    popover.setAttribute('role', 'menu')
    popover.setAttribute('popover', 'manual')
    popover.setAttribute('aria-label', label)
    // The popover lives in the browser top layer; crossing into it can leave
    // the trigger's hit area even though it remains a DOM descendant.
    popover.addEventListener('pointerenter', () => keepSummaryHover(group))
    popover.addEventListener('pointerleave', deferHoverClose)
    const heading = document.createElement('span')
    heading.setAttribute('data-prts-session-summary-heading', '')
    const headingLabel = document.createElement('strong')
    headingLabel.textContent = label
    const hint = document.createElement('small')
    hint.textContent = '选择会话'
    heading.append(headingLabel, hint)
    popover.append(heading)
    const reply = document.createElement('section')
    reply.setAttribute('data-prts-summary-reply', '')
    reply.setAttribute('data-prts-preserve-popup-style', '')
    reply.setAttribute('role', 'note')
    reply.setAttribute('popover', 'manual')
    reply.hidden = true
    reply.append(document.createElement('strong'), document.createElement('p'))
    group.addEventListener('pointerleave', () => preview.leave())
    group.addEventListener('focusout', event => {
      if (!group.contains(event.relatedTarget)) preview.leave()
    })
    const list = document.createElement('span')
    list.setAttribute('data-prts-summary-list', '')
    popover.append(list)
    const spaceNotice = document.createElement('div')
    spaceNotice.setAttribute('data-prts-summary-space-notice', '')
    spaceNotice.textContent = '空间不足，无法显示会话预览。建议扩大窗口，或在辅助功能中关闭预览。'
    popover.append(spaceNotice)
    let boundsFrame
    const checkBounds = () => {
      window.cancelAnimationFrame(boundsFrame)
      boundsFrame = undefined
      if (!group.isConnected) return
      // Escape the host sidebar's clipped region without changing its layout.
      if (typeof popover.showPopover === 'function' && !popover.matches(':popover-open')) popover.showPopover()
      const header = group.closest('[data-prts-session-summary-header]')?.getBoundingClientRect()
      if (!header) return
      const triggerBounds = trigger.getBoundingClientRect()
      popover.style.setProperty('--prts-summary-anchor-left', (triggerBounds.left - header.left) + 'px')
      popover.style.setProperty('--prts-summary-anchor-width', triggerBounds.width + 'px')
      Object.assign(popover.style, {position:'fixed', boxSizing:'border-box', margin:'0', left:header.left+'px',
        width:header.width+'px', right:'auto', bottom:'auto'})
      popover.removeAttribute('data-prts-summary-no-space')
      popover.removeAttribute('data-prts-summary-no-room')
      const viewport = window.visualViewport
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0
      const right = left + (viewport?.width ?? window.innerWidth) - 8
      const bottom = top + (viewport?.height ?? window.innerHeight) - 8
      const fits = rect => rect.left >= left + 8 && rect.top >= top + 8 && rect.right <= right && rect.bottom <= bottom
      // Measure the final layout, independent of the opening transform animation.
      const place = () => {
        popover.removeAttribute('data-prts-summary-above')
        const belowGap = Math.max(0, header.bottom - triggerBounds.bottom) + 'px'
        popover.style.setProperty('--prts-summary-trigger-gap', belowGap)
        const rect = popover.getBoundingClientRect()
        const below = triggerBounds.bottom
        const candidate = y => ({left: rect.left, right: rect.right, top: y, bottom: y + popover.offsetHeight})
        popover.style.top = below + 'px'
        if (fits(candidate(below))) return true
        popover.setAttribute('data-prts-summary-above', '')
        // The transparent hover bridge must leave the first row's toolbar clickable.
        const tools = summaryRoot?.parentElement?.querySelector('[data-prts-organize]')?.getBoundingClientRect()
        popover.style.setProperty('--prts-summary-tools-x', tools && tools.bottom <= triggerBounds.top ? (tools.left - header.left) + 'px' : '100%')
        popover.style.setProperty('--prts-summary-trigger-gap', Math.max(0, triggerBounds.top - header.top) + 'px')
        const above = triggerBounds.top - popover.offsetHeight
        if (fits(candidate(above))) { popover.style.top = above + 'px'; return true }
        popover.removeAttribute('data-prts-summary-above')
        popover.style.setProperty('--prts-summary-trigger-gap', belowGap)
        return false
      }
      if (place()) { trigger.removeAttribute('title'); return }
      popover.setAttribute('data-prts-summary-no-space', '')
      trigger.title = spaceNotice.textContent
      if (!place()) popover.setAttribute('data-prts-summary-no-room', '')
    }
    const scheduleBounds = () => {
      if (boundsFrame === undefined) boundsFrame = window.requestAnimationFrame(checkBounds)
    }
    const onScroll = event => {
      // Scrolling a sibling pane cannot move this menu's anchor.
      if (event.target === document || event.target.contains?.(trigger)) scheduleBounds()
    }
    const boundsObserver = window.ResizeObserver ? new window.ResizeObserver(scheduleBounds) : undefined
    boundsObserver?.observe(popover)
    boundsObserver?.observe(summaryRoot)
    // Re-entering the trigger need not re-enter its group (the list is a descendant).
    // Run after enterPreviewState so measurement sees the current status list.
    trigger.addEventListener('pointerenter', checkBounds)
    trigger.addEventListener('focus', checkBounds)
    window.addEventListener('resize', scheduleBounds)
    document.addEventListener('scroll', onScroll, true)
    window.visualViewport?.addEventListener('resize', scheduleBounds)
    window.visualViewport?.addEventListener('scroll', scheduleBounds)
    const entries = new Map()
    const update = items => {
      scheduleBounds()
      setText(count, items.length)
      trigger.setAttribute('aria-label', `${label} ${items.length}`)
      const ids = new Set(items.map(item => item.id))
      for (const [id, entry] of entries) {
        if (ids.has(id)) continue
        stopTitles.get(entry.button)?.()
        stopTitles.delete(entry.button)
        entry.button.remove()
        entries.delete(id)
      }
      for (const [index, incoming] of items.entries()) {
        const existing = entries.get(incoming.id)
        if (existing) {
          if (existing.item.title !== incoming.title) {
            stopTitles.get(existing.button)?.()
            setText(existing.button.querySelector('[data-prts-summary-title] > span'), incoming.title)
          }
          Object.assign(existing.item, incoming)
          let detail = existing.button.querySelector('[data-prts-session-summary-item-status]')
          if (incoming.statusLabel && !detail) { detail = document.createElement('small'); detail.setAttribute('data-prts-session-summary-item-status',''); existing.button.append(detail) }
          if (incoming.statusLabel) setText(detail, incoming.statusLabel)
          else detail?.remove()
          existing.button.setAttribute('aria-label', incoming.statusLabel ? `${incoming.title}，${incoming.statusLabel}` : incoming.title)
          if (list.children[index] !== existing.button) list.insertBefore(existing.button, list.children[index] ?? null)
          continue
        }
        const item = {...incoming}
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'menuitem')
      button.setAttribute('data-prts-session-summary-item', item.id)
      button.append(createSessionStatusSignal(document, state))
      const title = document.createElement('span')
      title.setAttribute('data-prts-summary-title', '')
      const text = document.createElement('span')
      text.textContent = item.title
      title.append(text)
      button.append(title)
      const viewing = document.createElement('em')
      viewing.setAttribute('data-prts-preview-marker', '')
      viewing.textContent = '预览中'
      button.append(viewing)
      button.setAttribute('aria-label', item.title)
      stopTitles.set(button, scrollSummaryTitle(button, title, text, window))
      const showReply = () => {
        if (summaryDismissed) return
        const key = {ongoing:'previewOngoing',warning:'previewWarning',error:'previewDone',done:'previewDone'}[state]
        if (previewPreferences[key] === false) { preview.stop(); return }
        preview.show(item.id, reply, item.title, button)
      }
      button.addEventListener('pointermove', showReply)
      button.addEventListener('pointerleave', () => preview.leave())
      button.addEventListener('focus', showReply)
      if (item.statusLabel) {
        const detail = document.createElement('small')
        detail.setAttribute('data-prts-session-summary-item-status', '')
        detail.textContent = item.statusLabel
        button.append(detail)
        button.setAttribute('aria-label', `${item.title}，${item.statusLabel}`)
      }
      button.addEventListener('click', event => {
        event.stopPropagation()
        preview.stop()
        openSession(item.id)
      })
      list.insertBefore(button, list.children[index] ?? null)
      entries.set(item.id, {item, button})
      }
    }
    update(items)
    summaryGroups.set(state, {group, update, dispose: () => {
      boundsObserver?.disconnect()
      window.cancelAnimationFrame(boundsFrame)
      window.removeEventListener('resize', scheduleBounds)
      document.removeEventListener('scroll', onScroll, true)
      window.visualViewport?.removeEventListener('resize', scheduleBounds)
      window.visualViewport?.removeEventListener('scroll', scheduleBounds)
      for (const {button} of entries.values()) { stopTitles.get(button)?.(); stopTitles.delete(button) }
      if (hoveredSummary === group) clearSummaryHover()
      group.remove()
    }})
    popover.append(reply)
    group.append(trigger, popover)
    return group
  }

  function syncSummary({ header, label }, next, fromService, rowsByElement) {
    if (previewPreferences.sessionPreview === false || !header || !label) {
      heldPreviewState = undefined
      preview.stop()
      clearSummaryEffects()
      summaryRoot?.remove()
      summaryRoot = undefined
      summarySignature = ''
      return
    }
    header.setAttribute('data-prts-session-summary-header', '')
    label.setAttribute('data-prts-session-summary-label', '')
    next.add(header)
    next.add(label)
    const rows = [...fromService]
    const statePriority = { done: 1, error: 2, ongoing: 3, warning: 4 }
    for (const [row, entry] of rowsByElement) {
      const { state } = entry
      if (!state) continue
      const title = entry.title?.textContent.trim()
      if (!title) continue
      const id = rowSessionId(row) || title
      const statusLabel = state === 'error' ? SUMMARY_LABELS.error : undefined
      const index = rows.findIndex(item => item.id === id || item.title === title)
      if (index === -1) {
        rows.push({ id, title, state, statusLabel })
      } else if (statePriority[state] > statePriority[rows[index].state]) {
        rows[index] = { ...rows[index], state, statusLabel: statusLabel ?? rows[index].statusLabel }
      }
    }
    // Do not move the row/menu to another status behind a frozen preview.
    const pinned = preview.pinnedState()
    if (pinned?.state) {
      const index = rows.findIndex(item => item.id === pinned.id)
      if (index !== -1) rows[index] = { ...rows[index], state: pinned.state, statusLabel: undefined }
    }
    // While reading a preview, preserve surviving rows' positions and append
    // newcomers. No persistent ordering: the next idle sync uses host order.
    const orderedState = state => {
      const items = rows.filter(item => item.state === state)
      if (!preview.isOpen() || !summaryRoot) return items
      const remaining = new Map(items.map(item => [item.id, item]))
      const stable = []
      for (const row of summaryRoot.querySelectorAll(`[data-prts-session-summary-group="${state}"] [data-prts-session-summary-item]`)) {
        const id = row.getAttribute('data-prts-session-summary-item')
        if (remaining.has(id)) { stable.push(remaining.get(id)); remaining.delete(id) }
      }
      return [...stable, ...remaining.values()]
    }
    const groups = SESSION_STATES.map(state => [state, orderedState(state)])
    if (heldPreviewState && !rows.some(item => item.state === heldPreviewState)) heldPreviewState = undefined
    const signature = JSON.stringify({
      heldPreviewState,
      groups: groups.map(([state, items]) => [state, items.map(item => [item.id, item.title, item.statusLabel])]),
    })
    if (!summaryRoot) {
      summaryRoot = document.createElement('span')
      summaryRoot.setAttribute('data-prts-owned-session-summary', '')
      summaryRoot.setAttribute('data-prts-session-summary', '')
      summaryRoot.setAttribute('role', 'group')
      summaryRoot.setAttribute('aria-label', '会话状态总览')
    }
    // React may replace the label in the same header between two scans.
    if (label.nextElementSibling !== summaryRoot) label.insertAdjacentElement('afterend', summaryRoot)
    const labelHidden = Array.from(label.classList).some(name => /hidden/i.test(name))
    summaryRoot.toggleAttribute('data-prts-summary-search-hidden', labelHidden)
    summaryRoot.toggleAttribute('data-prts-summary-dismissed', summaryDismissed)
    summaryRoot.hidden = rows.length === 0
    if (signature === summarySignature) return
    summarySignature = signature
    for (const [state, items] of groups) {
      const existing = summaryGroups.get(state)
      if (!items.length) { existing?.dispose(); summaryGroups.delete(state); continue }
      if (existing) existing.update(items)
      else summaryRoot.append(buildSummaryGroup(state, SUMMARY_LABELS[state], items))
    }
    let position = 0
    for (const state of SESSION_STATES) {
      const group = summaryGroups.get(state)?.group
      if (group && summaryRoot.children[position++] !== group) summaryRoot.insertBefore(group, summaryRoot.children[position - 1] ?? null)
      group?.removeAttribute('data-prts-preview-open')
    }
    preview.reanchor(summaryRoot)
    if (heldPreviewState) summaryRoot.querySelector(`[data-prts-session-summary-group="${heldPreviewState}"]`)?.setAttribute('data-prts-preview-open', '')
  }

  function scheduleVectors() {
    if (resizeFrame !== undefined || !dirtyVectors.size) return
    const requestFrame = window?.requestAnimationFrame?.bind(window) ?? (callback => window?.setTimeout?.(callback, 0))
    resizeFrame = requestFrame?.(flushVectors)
  }

  function flushVectors() {
    if (resizeFrame !== undefined) {
      if (window?.cancelAnimationFrame) window.cancelAnimationFrame(resizeFrame)
      else window?.clearTimeout?.(resizeFrame)
    }
    resizeFrame = undefined
    const measurements = []
    for (const [owner, observedSize] of dirtyVectors) {
      if (!vectorOwners.has(owner) || !owner.isConnected) continue
      let size = observedSize
      if (!size) {
        const box = owner.getBoundingClientRect?.()
        size = {
          width: owner.clientWidth || owner.offsetWidth || box?.width || 0,
          height: owner.clientHeight || owner.offsetHeight || box?.height || 0,
        }
      }
      const previous = vectorSizes.get(owner)
      if (previous?.width === size.width && previous?.height === size.height) continue
      vectorSizes.set(owner, size)
      measurements.push([owner, size])
    }
    dirtyVectors.clear()
    for (const [owner, size] of measurements) renderFacilityGraphic(owner, size)
  }

  function registerVector(owner, options, next, nextVectorOwners) {
    if (!owner) return
    const previousGraphic = owner.querySelector?.(':scope > svg[data-prts-facility-svg]')
    const previousSessionNotch = previousGraphic?.hasAttribute('data-prts-session-notch')
    const graphic = ensureFacilityGraphic(document, owner, options)
    if (!graphic) return
    next.add(graphic)
    nextVectorOwners.add(owner)
    if (!vectorOwners.has(owner)) {
      // The initial observation supplies the size before paint without forcing
      // layout while the host is switching conversations.
      if (resizeObserver) resizeObserver.observe(owner)
      else dirtyVectors.set(owner, undefined)
    } else if (previousGraphic !== graphic || previousSessionNotch !== Boolean(options.sessionNotch)) {
      const size = vectorSizes.get(owner)
      vectorSizes.delete(owner)
      if (size || !resizeObserver) dirtyVectors.set(owner, size)
    }
  }

  function syncVectorOwners(next) {
    for (const owner of vectorOwners) {
      if (next.has(owner)) continue
      resizeObserver?.unobserve?.(owner)
      dirtyVectors.delete(owner)
      vectorSizes.delete(owner)
    }
    vectorOwners = next
    scheduleVectors()
  }

  let hoverRow, pickupTimer, pickupRoot, pickupDeadline
  let scrollTimer, treePointer
  let waitForMouse = false

  // DSH delegates row marquee and hover cards to bubbling pointer boundaries.
  // Give it one exit and one re-entry, keeping real click and drag targets intact.
  function rowBoundary(type, pointer, relatedTarget) {
    if (!pointer?.target.isConnected) return
    const { target, pointerId, clientX, clientY } = pointer
    target.dispatchEvent(new window.PointerEvent(type, {
      bubbles: true, pointerType: 'mouse', pointerId, clientX, clientY, relatedTarget,
    }))
  }
  function finishScroll() {
    scrollTimer = undefined
    pickupRoot.removeAttribute('data-prts-scrolling')
    lifelineAnimator.setScrolling(false)
  }
  // A single deadline per hovered row. Pointer movement extends it without
  // cancelling and allocating a new timeout on every input event.
  function settlePickup() {
    pickupTimer = undefined
    const remaining = pickupDeadline - window.performance.now()
    if (remaining > 0) pickupTimer = window.setTimeout(settlePickup, remaining)
    else hoverRow?.setAttribute('data-prts-pickup-ready', 'paused')
  }
  function moveOverRows(event) {
    if (pickupDeadline !== undefined && event.pointerType === 'mouse' && !event.buttons
      && (event.movementX || event.movementY)) {
      pickupDeadline = window.performance.now() + PICKUP_IDLE_MS
      if (pickupTimer === undefined) {
        hoverRow.setAttribute('data-prts-pickup-ready', '')
        pickupTimer = window.setTimeout(settlePickup, PICKUP_IDLE_MS)
      }
    }
    // A stationary mouse can receive new targets as the list scrolls or rerenders.
    if (!waitForMouse || scrollTimer !== undefined || event.pointerType !== 'mouse'
      || event.buttons || (!event.movementX && !event.movementY) || !event.target.closest('[role="tree"]')) return
    waitForMouse = false
    rowBoundary('pointerover', event, null)
  }
  function scrollRows(event) {
    const pane = event.target
    // Chromium can deliver row boundary events before the first scroll event.
    if (event.type === 'wheel') {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        || !pane.closest('[data-sidebar-list-area], [role="tree"]')) return
    } else if (!pane.matches('[data-sidebar-list-area], [data-sidebar-scrollport], [role="tree"]')
      && !pane.querySelector('[role="tree"]')) return
    if (scrollTimer === undefined) {
      pickupRoot.setAttribute('data-prts-scrolling', '')
      lifelineAnimator.setScrolling(true)
      if (!waitForMouse) {
        waitForMouse = true
        // Leave the row inside DSH's column. The outer theme shell would
        // trigger its pointerleave and fade the entire sidebar's scrollbars.
        const list = treePointer?.target.closest('[data-sidebar-list-area], [data-slot="sidebar.workspaces"]')
        rowBoundary('pointerout', treePointer, list)
        clearRowHover()
      }
    } else window.clearTimeout(scrollTimer)
    scrollTimer = window.setTimeout(finishScroll, SCROLL_IDLE_MS)
  }

  function clearRowHover() {
    if (pickupTimer !== undefined) window.clearTimeout(pickupTimer)
    pickupTimer = pickupDeadline = undefined
    if (!hoverRow) return
    hoverRow.removeAttribute('data-prts-row-hover')
    hoverRow.removeAttribute('data-prts-pickup-ready')
    lifelineAnimator.refreshMotion(hoverRow)
    hoverRow = undefined
  }
  function pickupOver(event) {
    treePointer = event.pointerType === 'mouse' && event.target.closest('[role="tree"]') ? event : undefined
    if (waitForMouse && treePointer) {
      event.stopPropagation()
      return
    }
    const touch = sessionPointerInput(event)
    if (touch) {
      clearRowHover()
      return
    }
    // Only the settled row drives theme selectors. Native :hover still follows
    // real hit targets, but no longer invalidates the decorative SVG subtrees.
    const row = event.target.closest?.('[data-prts-session-row], [data-prts-workspace-row]')
    if (row === hoverRow) return
    clearRowHover()
    if (!row) return
    hoverRow = row
    row.setAttribute('data-prts-row-hover', '')
    lifelineAnimator.refreshMotion(row)
    if (!row.hasAttribute('data-prts-session-row')) return
    pickupTimer = window.setTimeout(() => {
      pickupTimer = undefined
      if (!row.isConnected || hoverRow !== row) return
      ensurePickupBars(row.querySelector('[data-prts-session-pickup]'))
      row.setAttribute('data-prts-pickup-ready', '')
      pickupDeadline = window.performance.now() + PICKUP_IDLE_MS
      pickupTimer = window.setTimeout(settlePickup, PICKUP_IDLE_MS)
    }, 100)
  }
  function pickupOut(event) {
    if (event.pointerType === 'mouse') {
      if (waitForMouse && event.target.closest('[role="tree"]') && event.relatedTarget?.closest?.('[role="tree"]')) event.stopPropagation()
      treePointer = undefined
    }
    if (hoverRow && !hoverRow.contains(event.relatedTarget)) clearRowHover()
  }
  function sessionPointerInput(event) {
    const row = event.target.closest?.('[data-prts-session-row]')
    const touch = event.pointerType === 'touch' || event.pointerType === 'pen'
    if (row && event.pointerType) row.toggleAttribute('data-prts-session-touch', touch)
    return touch
  }
  function pickupDown(event) {
    if (sessionPointerInput(event)) {
      treePointer = undefined
      clearRowHover()
    } else if (event.pointerType === 'mouse') beginCardPress(event)
  }

  function queueScan() {
    if (!adapterActive || scanFrame !== undefined) return
    const requestFrame = window?.requestAnimationFrame?.bind(window) ?? (callback => window?.setTimeout?.(callback, 0))
    scanFrame = requestFrame(() => {
      scanFrame = undefined
      scan()
    })
  }

  function adaptRow(row, kind) {
    if (!owned.has(row)) {
      // Cloned rows copy transient attributes without their pointer or timer.
      row.removeAttribute('data-prts-row-hover')
      row.removeAttribute('data-prts-pickup-ready')
      if (row.hasAttribute('data-prts-session-row')) row.querySelector(LEAVING_PIN)?.remove()
    }
    const nodes = new Set()
    const vectors = new Set()
    const controls = resolveRowControls(row, kind)
    const session = kind === 'session'
    const face = ensureFacilityFace(document, row, kind, nodes)
    const spine = ensureFacilitySpine(document, row, kind, nodes)
    registerVector(face, { kind: 'face', topNotch: true, sessionNotch: session, texture: session ? 'pickup' : 'silhouette' }, nodes, vectors)
    registerVector(spine, { kind: 'spine' }, nodes, vectors)
    const title = resolveRowTitle(row, kind, controls.actions)
    // DSH scrolls and masks the title itself. Keep the counter outside it.
    if (session && title) {
      let number = title.previousElementSibling
      if (!number?.hasAttribute('data-prts-session-number')) {
        number = document.createElement('span')
        number.setAttribute('data-prts-session-number', '')
        number.setAttribute('aria-hidden', 'true')
        title.before(number)
      }
      nodes.add(number)
    }
    markSidebarNode(row, `data-prts-${kind}-row`, nodes)
    markSidebarNode(title, 'data-prts-row-title', nodes)
    markSidebarNode(controls.actions, `data-prts-${kind}-actions`, nodes)
    markSidebarNode(controls.anchor, `data-prts-${kind}-menu-anchor`, nodes)
    markSidebarNode(controls.menu, `data-prts-${kind}-menu`, nodes)
    registerVector(controls.menu, { kind: 'button' }, nodes, vectors)
    const entry = { kind, nodes, vectors, title, menu: controls.menu }
    if (!session) {
      const icon = resolveWorkspaceIcon(row, title, controls.actions)
      markSidebarNode(icon, 'data-prts-workspace-icon', nodes)
      markSidebarNode(resolveWorkspaceDisclosure(row, title, controls.actions, icon), 'data-prts-workspace-disclosure', nodes)
      markSidebarNode(controls.create, 'data-prts-workspace-create', nodes)
      registerVector(controls.create, { kind: 'button' }, nodes, vectors)
      return entry
    }

    const state = nativeSessionState(row)
    if (state) setSidebarAttribute(row, 'data-prts-session-state', state)
    else row.removeAttribute('data-prts-session-state')
    const spinner = state === 'ongoing'
      ? row.querySelector('svg[data-state="ongoing"], span[data-state="ongoing"][aria-hidden="true"]')
      : undefined
    if (spinner) {
      let marker = spinner.querySelector(':scope > :is([data-prts-running-marker], [data-prts-owned-session-status])')
      if (!marker) {
        if (spinner.matches('svg')) {
          marker = createRunningMarker(document)
        } else {
          marker = createSessionStatusSignal(document, 'ongoing')
          marker.removeAttribute('data-prts-session-summary-signal')
          marker.setAttribute('data-prts-owned-session-status', '')
        }
        spinner.append(marker)
      }
      nodes.add(marker)
      markSidebarNode(spinner, 'data-prts-running-surface', nodes)
    }
    const trailing = resolveSessionTrailing(row, title, controls.actions)
    markSidebarNode(trailing.time, 'data-prts-session-time', nodes)
    markSidebarNode(trailing.resting, 'data-prts-session-resting', nodes)
    markSidebarNode(trailing.pin, 'data-prts-session-pin', nodes)
    // Clones copy the attributes, but not the timeout or animation that clears them.
    if (!owned.has(row)) row.removeAttribute('data-prts-menu-closing')
    if (trailing.pin && !owned.has(trailing.pin)) {
      trailing.pin.removeAttribute('data-prts-pin-pending')
      trailing.pin.removeAttribute('data-prts-pin-moving')
    }
    for (const action of controls.quickActions ?? []) markSidebarNode(action, 'data-prts-session-quick-actions', nodes)
    entry.state = state
    entry.pin = trailing.pin
    return entry
  }

  function scan() {
    if (!adapterActive) return
    syncContextMenuSource()
    menuRows.clear()
    menuRowsByKey.clear()
    syncSummarySources()
    const summaries = readSummaries()
    const root = document?.querySelector?.('[data-prts-region="sessions"] [data-slot="sidebar.workspaces"]')
    const section = resolveSectionHeader(root)
    organizer.sync(section.native ? section.label : undefined)
    const next = new Set()
    const nextPins = new Map()
    const unpinned = new Map()
    const nextVectorOwners = new Set()
    const nextRows = new Map()
    // Order and pin transitions belong to the list. Only changed rows need DOM discovery.
    function syncRow(row, kind) {
      const cached = rowCache.get(row)
      const entry = cached?.kind === kind ? cached : adaptRow(row, kind)
      nextRows.set(row, entry)
      for (const node of entry.nodes) next.add(node)
      for (const owner of entry.vectors) nextVectorOwners.add(owner)
      trackRowMenu(row, entry.menu)
      return entry
    }
    if (root) {
      for (const projection of root.querySelectorAll('[data-prts-owned-projection]')) projection.remove()
      for (const row of root.querySelectorAll('div[role="treeitem"][aria-expanded]')) {
        syncRow(row, 'workspace')
      }
      if (cardPress && (!root.contains(cardPress.row) || rowSessionId(cardPress.row) !== selectionTarget)) clearSelectionTarget()
      if (selectionTarget && Array.from(root.querySelectorAll('[role="treeitem"][aria-selected="true"]')).some(row => rowSessionId(row) === selectionTarget)) clearSelectionTarget()
      // The RC workspace browser also renders unkeyed search hits as treeitems.
      for (const row of root.querySelectorAll('div[role="treeitem"][aria-selected]')) {
        if (section.native && !row.getAttribute('data-row-key')?.startsWith('session:')) continue
        const { pin } = syncRow(row, 'session')
        const id = rowSessionId(row)
        // A pinned copy can coexist with the ordinary row. Wait for all
        // copies before deciding that the session lost its pin.
        if (id && !nextPins.get(id)) {
          const previous = sessionPins.get(id)
          const index = nextPins.size
          nextPins.set(id, pin ? { pin, index } : null)
          // Carry an unplayed landing across a remount. A reversal during
          // the glide just keeps the blade in its original state.
          const awaitingLanding = previous && previous.pin !== pin && previous.pin.dataset.prtsPinPending === ''
          if (pin && (previous === null || awaitingLanding)) {
            const leaving = row.querySelector(LEAVING_PIN)
            leaving?.remove()
            if (leaving?.dataset.prtsPinPending !== 'held' && pin.querySelector(':scope > svg')) queueSessionPin(pin)
          } else if (pin && previous?.pin === pin && previous.index > index) {
            raiseMovingPin(pin)
          } else if (!pin && previous && !awaitingLanding) {
            unpinned.set(id, row)
          }
        }
      }
      for (const [id, row] of unpinned) {
        if (!nextPins.get(id)) queueSessionUnpin(row)
      }
      syncSummary(section, next, summaries, nextRows)
    } else {
      preview.stop()
      clearSummaryEffects()
      summaryRoot?.remove()
      summaryRoot = undefined
      summarySignature = ''
    }
    for (const node of owned) {
      if (next.has(node)) continue
      if (node.hasAttribute?.('data-prts-running-marker')
        || node.hasAttribute?.('data-prts-session-number')
        || node.hasAttribute?.('data-prts-owned-session-status')
        || node.hasAttribute?.('data-prts-owned-projection')
        || node.hasAttribute?.('data-prts-owned-facility')
        || node.hasAttribute?.('data-prts-owned-facility-spine')
        || node.hasAttribute?.('data-prts-owned-facility-vector')) {
        node.remove()
        continue
      }
      for (const attribute of OWNED_ATTRIBUTES) node.removeAttribute?.(attribute)
    }
    syncSelection(root)
    syncVectorOwners(nextVectorOwners)
    if (hoverRow && !nextRows.has(hoverRow)) clearRowHover()
    rowCache = nextRows
    sessionPins = nextPins
    owned = next
    syncSessionReveal(root)
  }

  function clear() {
    for (const pin of document?.querySelectorAll?.(LEAVING_PIN) ?? []) pin.remove()
    preview.stop()
    clearSummaryEffects()
    lifelineAnimator.setTarget(undefined, undefined)
    for (const node of document?.querySelectorAll?.('[data-prts-running-marker], [data-prts-session-number], [data-prts-owned-session-status], [data-prts-owned-projection], [data-prts-owned-facility], [data-prts-owned-facility-spine], [data-prts-owned-facility-vector], [data-prts-owned-facility-defs]') ?? []) node.remove()
    for (const node of owned) {
      for (const attribute of OWNED_ATTRIBUTES) node.removeAttribute?.(attribute)
    }
    for (const attribute of OWNED_ATTRIBUTES) {
      for (const node of document?.querySelectorAll?.(`[${attribute}]`) ?? []) node.removeAttribute(attribute)
    }
    for (const owner of vectorOwners) vectorSizes.delete(owner)
    vectorOwners.clear()
    dirtyVectors.clear()
    owned.clear()
    rowCache.clear()
    sessionPins.clear()
    summaryRoot?.remove()
    summaryRoot = undefined
    summarySignature = ''
  }

  return {
    start(preferences = {}) {
      const keys = ['sessionPreview','previewOngoing','previewTools','previewWarning','previewDone','previewDoubleClick', 'previewFollowOngoing', 'previewFollowWarning', 'previewReplyLimit']
      if (keys.some(key => previewPreferences[key] !== preferences[key])) preview.stop()
      previewPreferences = Object.fromEntries(keys.map(key => [key, preferences[key]]))
      if (!document) return
      organizer.configure(preferences)
      adapterActive = true
      lifelineAnimator.start()
      ensureFacilityTextureDefs(document)
      const ResizeObserver = window?.ResizeObserver
      if (!resizeObserver && typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(entries => {
          for (const entry of entries) {
            const rect = entry.contentRect
            if (rect && vectorOwners.has(entry.target)) {
              dirtyVectors.set(entry.target, { width: rect.width, height: rect.height })
            }
          }
          // ResizeObserver runs before paint. Update only the SVG geometry here so
          // the previous viewBox is never stretched across the new card width.
          flushVectors()
        })
      }
      rowCache.clear()
      scan()
      if (observer || !window?.MutationObserver) return
      const observationRoot = document.querySelector('[data-prts-region="sessions"]')
      if (!observationRoot) return
      pickupRoot = observationRoot
      pickupRoot.addEventListener('wheel', scrollRows, { passive: true })
      pickupRoot.addEventListener('scroll', scrollRows, { capture: true, passive: true })
      pickupRoot.addEventListener('pointermove', moveOverRows)
      pickupRoot.addEventListener('pointerover', pickupOver)
      pickupRoot.addEventListener('pointerout', pickupOut)
      pickupRoot.addEventListener('pointerdown', pickupDown, true)
      document.addEventListener('dragstart', prepareRowDrag)
      observer = new window.MutationObserver(mutations => {
        syncContextMenuSource()
        const relevant = mutations.filter(mutation => {
          // Since 0.4 the shell marks only the list when the pointer leaves.
          // A captured pointer can miss its row boundary. Never rescan cards.
          if (mutation.attributeName === 'data-sidebar-scrollbar-quiet') {
            if (hoverRow && mutation.target.hasAttribute('data-sidebar-scrollbar-quiet') && mutation.target.contains(hoverRow)) {
              treePointer = undefined
              clearRowHover()
            }
            return false
          }
          if (mutation.target.closest?.('[data-prts-owned-session-summary], [data-prts-owned-facility]')) return false
          const row = mutation.target.closest('[data-prts-session-row], [data-prts-workspace-row]')
          if (mutation.type === 'childList' && mutation.addedNodes.length + mutation.removedNodes.length === 1
            && (mutation.addedNodes[0] ?? mutation.removedNodes[0]).matches?.(LEAVING_PIN)) return false
          // Adding our own decorations must not trigger a second scan after a mount.
          if (mutation.type === 'childList' && !mutation.removedNodes.length
            && Array.from(mutation.addedNodes).every(node => owned.has(node) && node.matches(
              '[data-prts-owned-facility], [data-prts-owned-facility-spine], [data-prts-owned-facility-vector], [data-prts-running-marker], [data-prts-session-number], [data-prts-owned-session-status]'))) return false
          if (mutation.type === 'childList' && !row) {
            const changed = [...mutation.addedNodes, ...mutation.removedNodes]
            if (changed.length && changed.every(node => node.nodeType === 1
              && node.matches('[role="status"]:not([data-state])')
              && !node.querySelector('[role="treeitem"], button, [data-state]'))) return false
            // Detached rows can change outside the observer before the next frame.
            for (const node of mutation.removedNodes) {
              if (node.nodeType !== 1 || node.isConnected) continue
              if (!rowCache.delete(node)) {
                for (const child of node.querySelectorAll('[data-prts-session-row], [data-prts-workspace-row]')) rowCache.delete(child)
              }
            }
          }
          if (mutation.type === 'attributes') {
            if (mutation.attributeName === 'aria-label' && mutation.oldValue !== 'Pinned'
              && mutation.target.getAttribute('aria-label') !== 'Pinned') return false
            if (cardPress && mutation.attributeName === 'aria-selected' && row === mutation.target
              && row.getAttribute('aria-selected') === 'true') clearSelectionTarget()
            if (mutation.attributeName === 'aria-expanded' && row && mutation.target === menuRows.get(row)) {
              syncRowMenu(row, menuRows.get(row))
              return false
            }
            if (mutation.attributeName === 'class') {
              const stableClasses = value => (value ?? '').split(/\s+/).filter(token => token
                && !(row && isMenuOpenClass(token))
                && !(!mutation.target.closest('[role="treeitem"]') && token.endsWith('_quietBars'))).sort().join(' ')
              if (stableClasses(mutation.oldValue) === stableClasses(mutation.target.getAttribute('class'))) {
                if (row) syncRowMenu(row, menuRows.get(row))
                return false
              }
            }
          }
          if (row) rowCache.delete(row)
          return true
        })
        const mountsContent = relevant.some(mutation => mutation.type === 'childList'
          && Array.from(mutation.addedNodes).some(node => node.nodeType === 1
            && (node.matches(FIRST_PAINT_CONTENT) || node.querySelector(FIRST_PAINT_CONTENT))))
        if (mountsContent) {
          // Finish row geometry and raise a pinned card before its first moving frame.
          window.cancelAnimationFrame?.(scanFrame)
          scanFrame = undefined
          scan()
          flushVectors()
        } else if (relevant.length) queueScan()
      })
      observer.observe(observationRoot, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['aria-expanded', 'aria-selected', 'class', 'data-state', 'data-row-key', 'data-session-id', 'aria-label', 'data-sidebar-scrollbar-quiet'],
        attributeOldValue: true,
      })
    },
    dispose() {
      clearRowHover()
      if (scrollTimer !== undefined) window.clearTimeout(scrollTimer)
      scrollTimer = treePointer = undefined
      waitForMouse = false
      pickupRoot?.removeAttribute('data-prts-scrolling')
      pickupRoot?.removeEventListener('wheel', scrollRows)
      pickupRoot?.removeEventListener('scroll', scrollRows, true)
      pickupRoot?.removeEventListener('pointermove', moveOverRows)
      pickupRoot?.removeEventListener('pointerover', pickupOver)
      pickupRoot?.removeEventListener('pointerout', pickupOut)
      pickupRoot?.removeEventListener('pointerdown', pickupDown, true)
      document?.removeEventListener('dragstart', prepareRowDrag)
      pickupRoot = undefined
      organizer.dispose()
      adapterActive = false
      stopContextMenu()
      stopContextMenu = () => {}
      contextMenuSource = activeMenuKey = undefined
      menuRows.clear()
      menuRowsByKey.clear()
      disconnectSummarySources()
      cancelReveal()
      document.removeEventListener('pointermove', resumeSummaryHover)
      summaryDismissed = false
      heldPreviewState = undefined
      document?.removeEventListener('pointerdown', dismissHeldPreview)
      document?.removeEventListener('keydown', dismissHeldPreview)
      observer?.disconnect()
      observer = undefined
      if (scanFrame !== undefined) {
        if (window?.cancelAnimationFrame) window.cancelAnimationFrame(scanFrame)
        else window?.clearTimeout?.(scanFrame)
      }
      scanFrame = undefined
      resizeObserver?.disconnect()
      resizeObserver = undefined
      if (resizeFrame !== undefined) {
        if (window?.cancelAnimationFrame) window.cancelAnimationFrame(resizeFrame)
        else window?.clearTimeout?.(resizeFrame)
      }
      resizeFrame = undefined
      lifelineAnimator.dispose()
      clear()
    },
  }
}
