export const WORKSPACE_MODES = Object.freeze({
  current: '仅保留当前工作区',
  recent: '保留最近使用的工作区',
  all: '收起全部工作区',
})
export const PROTECTIONS = Object.freeze({ running: '运行中', pending: '待处理', unread: '有未读消息' })
export const DEFAULT_PROTECTIONS = Object.freeze({ running: true, pending: true, unread: false })
export const RECENT_NOTE = '运行中始终保留，结束后重新计时。'
export const protects = (rule, flag) => rule[flag] || (flag === 'running' && rule.mode === 'recent')
export const validMinutes = value => Number.isSafeInteger(value) && value > 0

// Host preferences and exported theme files use scalar values. Keep only recognized fields.
export function readWorkspacePresets(raw) {
  let rows
  try { rows = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(rows)) return []
  const presets = []
  for (const row of rows) {
    const name = typeof row?.name === 'string' && row.name.trim()
    if (!name || typeof row.mode !== 'string' || !Object.hasOwn(WORKSPACE_MODES, row.mode)
      || (row.mode === 'recent' && !validMinutes(row.minutes))) continue
    presets.push({
      name, mode: row.mode, ...(row.mode === 'recent' && { minutes: row.minutes }),
      running: row.running !== false, pending: row.pending !== false, unread: row.unread === true,
    })
  }
  return presets
}

export function ruleLabel(rule) {
  return rule.mode === 'recent' ? `保留近 ${rule.minutes} 分钟` : WORKSPACE_MODES[rule.mode]
}

export function protectionLabel(rule) {
  const labels = Object.keys(PROTECTIONS).filter(key => protects(rule, key)).map(key => PROTECTIONS[key])
  return labels.length ? '同时保留' + labels.join('、') + '的工作区' : '不额外保留其他工作区'
}

function rootSession(byId, session) {
  let seen
  while (session && (session.origin === 'subagent' || session.origin === 'side') && !seen?.has(session.id)) {
    seen ??= new Set()
    seen.add(session.id)
    if (!byId[session.parentId]) break
    session = byId[session.parentId]
  }
  return session
}

export function selectionForSession(list, items, selectedId) {
  const main = selectedId && list.byId[selectedId]
  if (!main) return undefined
  const owner = rootSession(list.byId, main)
  const workspaceId = items.find(w => w.sessionIds.includes(owner.id))?.workspaceId ?? ''
  return { sessionId: main.id, workspaceId }
}

// Mirror DSH's nearest registered parent, including Windows paths and same-folder siblings.
function parentsOf(items) {
  const paths = new Map()
  for (const item of items) {
    const path = item.path ?? ''
    const normalized = /^[A-Za-z]:[/\\]|^\\\\/.test(path) ? path.replaceAll('\\', '/') : path
    paths.set(item.workspaceId, normalized.replace(/\/+$/, ''))
  }
  const parents = new Map()
  for (const [id, path] of paths) {
    let length = -1
    for (const [parent, dir] of paths) {
      if (dir.length > length && path.startsWith(dir + '/')) {
        parents.set(id, parent)
        length = dir.length
      }
    }
  }
  return parents
}

export function workspaceGroups(view, items) {
  const parents = view.groupBy === 'workspace-tree' ? parentsOf(items) : new Map()
  const ancestors = new Set(parents.values())
  const keys = items.map(w => w.workspaceId).concat('')
  const open = new Set(keys.filter(id => view.groupExpansion[id] ?? ancestors.has(id)))
  return { parents, open }
}

// Include child agents outside ordinary workspace membership. Only an observed
// stop counts as a finish, never a session disappearing from the list.
export function workspaceActivity(list, workspace, statuses, previousRunning, forMenu = true) {
  let owners
  function workspaceOf(id) {
    if (!owners) {
      owners = new Map()
      for (const w of workspace.items) for (const member of w.sessionIds) owners.set(member, w.workspaceId)
    }
    return owners.get(id) ?? ''
  }
  const activity = {
    mainSessionId: undefined,
    running: new Set(), pending: new Set(), unread: new Set(),
    runningIds: new Set(), stopped: new Set(), updatedAt: new Map(),
  }
  const archived = new Set(workspace.archivedSessionIds)
  function mark(rootId, id, session) {
    const status = statuses?.get(id)
    const running = status?.running ?? session?.running
    if (running) activity.runningIds.add(id)
    else if (running === false && previousRunning?.has(id)) activity.stopped.add(workspaceOf(rootId))
    // While closed, only a stop needs its workspace. Menu counts and the
    // latest timestamps are always recomputed when opening or applying a rule.
    if (!forMenu) return
    const key = workspaceOf(rootId)
    if (running) activity.running.add(key)
    const time = session?.updatedAt
    if (Number.isFinite(time) && time > (activity.updatedAt.get(key) ?? 0)) activity.updatedAt.set(key, time)
    if (status?.pendingInteraction) activity.pending.add(key)
    if (status ? status.completionUnread : session?.completed) activity.unread.add(key)
  }
  for (const session of Object.values(list.byId)) {
    // byId includes retained side sessions that are absent from list.ids.
    // Pick the first main view before filtering archived activity.
    if (activity.mainSessionId === undefined && session.retainedBy?.mainView > 0) activity.mainSessionId = session.id
    const root = rootSession(list.byId, session)
    if (archived.has(root.id)) continue
    mark(root.id, session.id, session)
    for (const child of list.projectionsBySession?.[session.id]?.values?.subagentCatalog ?? []) {
      mark(root.id, child.id, list.byId[child.id] ?? child)
    }
  }
  return activity
}

export function foldTargets({ open, parents, current, activity, visits, now }, rule) {
  if (rule.mode === 'current' && current === undefined) return []
  const keep = new Set()
  if (rule.mode !== 'all' && current !== undefined) keep.add(current)
  for (const flag of Object.keys(PROTECTIONS)) {
    if (protects(rule, flag)) for (const key of activity[flag]) keep.add(key)
  }
  if (rule.mode === 'recent') {
    if (!validMinutes(rule.minutes)) return []
    for (const key of open) {
      const updated = activity.updatedAt.get(key)
      const lastUse = Math.max(visits.get(key) ?? now, updated <= now ? updated : 0)
      if (now - lastUse < rule.minutes * 60000) keep.add(key)
    }
  }
  // Walking a Set also visits ancestors added along the way.
  for (const key of keep) if (parents.has(key)) keep.add(parents.get(key))
  return [...open].filter(key => !keep.has(key))
}
