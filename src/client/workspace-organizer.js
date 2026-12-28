import {
  DEFAULT_PROTECTIONS, PROTECTIONS, WORKSPACE_MODES, currentWorkspace, foldTargets,
  readWorkspacePresets, ruleLabel, protectionLabel, workspaceActivity, workspaceGroups,
} from './workspace-rules.js'

const STORAGE = 'dsh.ui.prts.workspace.'
const TIMES = [5, 15, 30, 60, 180]
const icon = path => `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`
const icons = {
  current: 'M2 5h6l2 2h8v10H2z M7 12h6',
  recent: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M10 5v5l3 2',
  all: 'M5 3l5 5 5-5 M5 17l5-5 5 5',
  undo: 'M7 4L2 9l5 5 M2 9h10a5 5 0 0 1 5 5v2',
  next: 'M8 5l5 5-5 5',
}
const action = (id, label) => `<button type="button" data-fold="${id}">${icons[id] ? icon(icons[id]) : ''}<span>${label}</span><output></output></button>`
const standard = `
  ${action('current', WORKSPACE_MODES.current)}
  <button type="button" data-times aria-expanded="false">${icon(icons.recent)}<span>${WORKSPACE_MODES.recent}</span>${icon(icons.next)}</button>
  ${action('all', WORKSPACE_MODES.all)}
  <fieldset><legend>常规整理时保留</legend>${Object.entries(PROTECTIONS).map(([key, label]) =>
    `<label><input type="checkbox" name="${key}">${label}的工作区</label>`).join('')}</fieldset>
  <button type="button" data-undo>${icon(icons.undo)}撤销上次整理</button>
`
const intervals = `<div data-fold-times hidden>
  <header><button type="button" data-back aria-label="返回整理菜单">‹</button>最近使用<small>将收起</small></header>
  ${TIMES.map(m => action(m, m >= 60 ? `近 ${m / 60} 小时` : `近 ${m} 分钟`)).join('')}
  <form><label>自定义<input aria-label="自定义分钟数" type="number" min="1" step="1" value="60" required>分钟</label>
    <button type="submit" data-fold="custom">收起 <output></output></button></form>
</div>`

export function createWorkspaceOrganizer({ document, window, getView, getSources, queueScan, dismissPreview }) {
  let enabled = false, view, unsubscribe, button, menu, presets, undo, current, previousList, previousItems
  let visits, protections, timer, refreshFrame, listeners, presetsOnly, notice, noticeTimer
  function load(key) {
    try { return JSON.parse(window.localStorage.getItem(STORAGE + key)) } catch { return null }
  }
  function save(key, value) {
    try { window.localStorage.setItem(STORAGE + key, JSON.stringify(value)) } catch {}
  }
  function record(key) {
    if (key === undefined) return
    visits.set(key, Date.now())
    save('visits', Object.fromEntries(visits))
  }
  function rememberExpansion(event) {
    if (!event.isTrusted || event.target.closest('button, input, a, [role="button"]')) return
    const row = event.target.closest('[data-row-key^="workspace:"][aria-expanded="false"]')
    if (!row || !row.closest('[data-slot="sidebar.workspaces"]')) return
    const id = row.dataset.rowKey.slice(10)
    window.queueMicrotask(() => {
      if (view?.getSnapshot().groupExpansion[id]) record(id)
    })
  }
  function selectedSessionId() {
    const row = button?.closest('[data-slot="sidebar.workspaces"]')?.querySelector('[aria-selected="true"]:is([data-row-key^="session:"], [data-session-id])')
    return row?.dataset.sessionId || row?.dataset.rowKey?.slice(8)
  }
  function track(list, workspace) {
    if (!list?.byId || list.phase !== 'ready' || workspace?.phase !== 'ready') return
    if (previousItems === workspace.items && previousList === list.byId) return
    if (previousItems !== workspace.items) {
      // Give workspaces first seen on this browser a full grace period.
      const keys = workspace.items.map(w => w.workspaceId).concat('')
      const now = Date.now()
      const prior = visits ?? new Map(Object.entries(load('visits') ?? {}))
      visits = new Map(keys.map(id => {
        const time = prior.get(id)
        return [id, Number.isFinite(time) && time <= now ? time : now]
      }))
      if (keys.some(id => !prior.has(id)) || visits.size !== prior.size) save('visits', Object.fromEntries(visits))
    }
    previousItems = workspace.items
    previousList = list.byId
    const next = currentWorkspace(list, workspace.items)
    if (next !== current) {
      record(current)
      current = next
      record(current)
    }
  }
  function snapshot() {
    const { list, workspace, statuses } = getSources()
    const state = view?.getSnapshot()
    if (!button.isConnected || !state || state.groupBy === 'flat' || !list?.byId || list.phase !== 'ready' || workspace?.phase !== 'ready'
      || workspace.state === 'loading' || workspace.state === 'error') return
    track(list, workspace)
    const { parents, open } = workspaceGroups(state, workspace.items)
    // Count only visible groups. A collapsed subtree keeps its own expansion preferences.
    const root = button.closest('[data-slot="sidebar.workspaces"]')
    const visible = new Set([...root.querySelectorAll('[data-row-key^="workspace:"]')]
      .map(row => row.dataset.rowKey.slice(10)))
    for (const key of open) if (!visible.has(key)) open.delete(key)
    // A retained main view can briefly be absent during navigation.
    const selected = current ?? currentWorkspace(list, workspace.items, selectedSessionId())
    return { parents, open, current: selected, visits, now: Date.now(), activity: workspaceActivity(list, workspace, statuses) }
  }
  function ruleFor(id) {
    if (id.startsWith('preset-')) return presets[Number(id.slice(7))]
    if (id === 'current' || id === 'all') return { ...protections, mode: id }
    const minutes = id === 'custom' ? menu.querySelector('form input').valueAsNumber : Number(id)
    return { ...protections, mode: 'recent', minutes }
  }
  function noMatch(data, rule) {
    if (!data) return '工作区正在同步，请稍后重试'
    if (rule.mode === 'current' && data.current === undefined) return '请先打开一个会话'
    if (!data.open.size) return '工作区已全部收起'
    if (rule.mode !== 'all' && data.open.size === 1 && data.open.has(data.current)) return '仅当前工作区处于展开状态'
    return '其余工作区都符合保留条件'
  }
  function clearNotice() {
    window.clearTimeout(noticeTimer)
    notice?.remove()
    notice = undefined
  }
  function notify(message, reversible = false) {
    clearNotice()
    notice = document.createElement('div')
    notice.setAttribute('data-prts-organizer-notice', '')
    notice.setAttribute('role', 'status')
    notice.textContent = message
    if (reversible) {
      const restore = document.createElement('button')
      restore.type = 'button'
      restore.textContent = '撤销'
      restore.onclick = () => execute('undo')
      notice.append(restore)
    }
    const anchor = button.getBoundingClientRect()
    document.body.append(notice)
    notice.style.left = Math.max(8, Math.min(anchor.left, window.innerWidth - notice.offsetWidth - 8)) + 'px'
    notice.style.top = Math.max(8, Math.min(anchor.bottom + 5, window.innerHeight - notice.offsetHeight - 8)) + 'px'
    noticeTimer = window.setTimeout(clearNotice, reversible ? 5000 : 3000)
  }
  function refresh() {
    if (!menu) return
    const data = snapshot()
    for (const item of menu.querySelectorAll('[data-fold]')) {
      const rule = ruleFor(item.dataset.fold)
      const count = data ? foldTargets(data, rule).length : 0
      if (rule.name) {
        const summary = item.querySelector('small')
        const text = count ? ruleLabel(rule) : noMatch(data, rule)
        if (summary.textContent !== text) summary.textContent = text
      }
      item.disabled = !count
      const output = item.querySelector('output')
      if (output.textContent !== String(count)) output.textContent = String(count)
    }
    const restore = menu.querySelector('[data-undo]')
    if (restore) restore.disabled = !undo?.length || !data
  }
  function execute(id) {
    const data = snapshot()
    const restoring = id === 'undo'
    const rule = restoring ? undefined : ruleFor(id)
    const targets = restoring ? undo : data && foldTargets(data, rule)
    if (!data || !targets?.length) {
      if (!menu && rule) notify(noMatch(data, rule))
      return refresh()
    }
    const keys = new Set(previousItems.map(w => w.workspaceId).concat(''))
    close(true)
    clearNotice()
    undo = restoring ? undefined : targets
    for (const key of targets) if (keys.has(key)) view.actions.setGroupExpanded(key, restoring)
    if (rule?.name) notify(`已收起 ${targets.length} 个工作区`, true)
  }
  function close(focus = false) {
    if (!menu) return
    listeners.abort()
    window.clearInterval(timer)
    menu.remove()
    menu = undefined
    button.setAttribute('aria-expanded', 'false')
    if (focus) button.focus({ preventScroll: true })
  }
  function open() {
    dismissPreview?.()
    clearNotice()
    if (presetsOnly && presets.length === 1) return execute('preset-0')
    const saved = load('protect')
    protections = { ...DEFAULT_PROTECTIONS }
    for (const key of Object.keys(protections)) if (typeof saved?.[key] === 'boolean') protections[key] = saved[key]
    menu = document.createElement('div')
    menu.setAttribute('data-prts-organizer', '')
    menu.setAttribute('role', 'dialog')
    menu.setAttribute('data-menu-popup', '')
    menu.setAttribute('aria-label', '工作区整理')
    menu.innerHTML = `<div data-fold-main>
      <header>${presetsOnly ? '我的预设' : '工作区整理'}<small>将收起</small></header>
      <div data-fold-presets hidden></div>
      ${presetsOnly ? '' : standard}
    </div>${presetsOnly ? '' : intervals}`
    const main = menu.querySelector('[data-fold-main]')
    const custom = menu.querySelector('form')
    const times = menu.querySelector('[data-fold-times]')
    const recent = menu.querySelector('[data-times]')
    const quick = menu.querySelector('[data-fold-presets]')
    if (presetsOnly) menu.setAttribute('data-presets-only', '')
    quick.hidden = !presets.length
    for (const [i, rule] of presets.entries()) {
      quick.insertAdjacentHTML('beforeend', action('preset-' + i, ''))
      const row = quick.lastElementChild
      const label = row.querySelector('span')
      label.textContent = rule.name
      label.append(document.createElement('small'))
      row.title = ruleLabel(rule) + ' · ' + protectionLabel(rule)
    }
    for (const check of main.querySelectorAll('input')) {
      check.checked = protections[check.name]
      check.onchange = () => {
        protections[check.name] = check.checked
        save('protect', protections)
        refresh()
      }
    }
    menu.onclick = event => {
      const target = event.target.closest('button')
      if (target?.hasAttribute('data-undo')) execute('undo')
      else if (target?.dataset.fold && target.type !== 'submit') execute(target.dataset.fold)
    }
    button.setAttribute('aria-expanded', 'true')
    document.body.append(menu)
    refresh()
    const anchor = button.getBoundingClientRect()
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - main.offsetWidth - 8))
    menu.style.left = left + 'px'
    menu.style.top = Math.max(8, Math.min(anchor.bottom + 5, window.innerHeight - main.offsetHeight - 8)) + 'px'
    const width = window.innerWidth
    const narrow = left + main.offsetWidth + 244 > width
    function showTimes(show, focus) {
      times.hidden = !show
      main.hidden = narrow && show
      recent.setAttribute('aria-expanded', String(show))
      if (show) {
        const start = narrow ? menu.getBoundingClientRect().top : recent.getBoundingClientRect().top
        times.style.left = (narrow ? left : left + main.offsetWidth - 1) + 'px'
        times.style.top = Math.max(8, Math.min(start, window.innerHeight - times.offsetHeight - 8)) + 'px'
      }
      if (focus) (show ? times.querySelector('button:not(:disabled)') : recent).focus()
    }
    if (times) {
      custom.oninput = refresh
      custom.onsubmit = event => { event.preventDefault(); execute('custom') }
      recent.onclick = () => showTimes(true, true)
      recent.onpointerenter = e => { if (!narrow && e.pointerType === 'mouse') showTimes(true, false) }
      main.onpointerover = e => { if (!times.hidden && !recent.contains(e.target)) showTimes(false, false) }
      times.querySelector('[data-back]').onclick = () => showTimes(false, true)
    }
    listeners = new window.AbortController()
    const options = { capture: true, signal: listeners.signal }
    document.addEventListener('pointerdown', e => {
      if (!menu.contains(e.target) && !button.contains(e.target)) close()
    }, options)
    document.addEventListener('focusin', e => {
      if (!menu.contains(e.target) && !button.contains(e.target)) close()
    }, options)
    document.addEventListener('keydown', e => {
      const inTimes = times && !times.hidden
      if (e.key === 'Escape' || (e.key === 'ArrowLeft' && inTimes && e.target.tagName !== 'INPUT')) {
        e.preventDefault()
        e.stopPropagation()
        if (inTimes) showTimes(false, true)
        else close(true)
      }
    }, options)
    window.addEventListener('resize', () => { if (window.innerWidth !== width) close() }, { signal: listeners.signal })
    timer = window.setInterval(refresh, 1000)
    main.tabIndex = -1
    ;(main.querySelector('button:not(:disabled)') ?? main).focus({ preventScroll: true })
  }
  function unmount() {
    clearNotice()
    close()
    button?.remove()
    button = undefined
  }
  function dispose() {
    unmount()
    unsubscribe?.()
    document?.removeEventListener('click', rememberExpansion, true)
    window?.cancelAnimationFrame?.(refreshFrame)
    view = unsubscribe = undo = current = previousList = previousItems = visits = refreshFrame = undefined
    enabled = false
  }
  function changed() {
    if (!view || refreshFrame !== undefined) return
    if (!menu) {
      const { list, workspace } = getSources()
      if (previousList === list?.byId && previousItems === workspace?.items) return
    }
    refreshFrame = window.requestAnimationFrame(() => {
      refreshFrame = undefined
      const { list, workspace } = getSources()
      track(list, workspace)
      refresh()
    })
  }
  function sync(root) {
    if (!enabled) return
    const next = getView()
    if (view !== next) {
      unsubscribe?.()
      undo = undefined
      view = next
      unsubscribe = view?.subscribe(queueScan)
    }
    const state = view?.getSnapshot()
    const header = root?.querySelector('[data-sidebar-workspace-header]')
    const label = header?.querySelector(':scope > span')
    if (!state?.groupExpansion || !label || /hidden/i.test(label.className) || state.groupBy === 'flat') return unmount()
    const { list, workspace } = getSources()
    track(list, workspace)
    if (!button) {
      button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('data-prts-organize', '')
      button.innerHTML = icon(icons.all)
      button.onclick = () => menu ? close(true) : open()
    }
    const direct = presetsOnly && presets.length === 1
    const title = direct ? '工作区整理 · ' + presets[0].name : '工作区整理'
    if (button.title !== title) {
      button.title = title
      button.setAttribute('aria-label', title)
      if (direct) {
        button.removeAttribute('aria-haspopup')
        button.removeAttribute('aria-expanded')
      } else {
        button.setAttribute('aria-haspopup', 'dialog')
        button.setAttribute('aria-expanded', 'false')
      }
    }
    // The native search control may be wrapped in a flex slot. Keep the status summary beside the label.
    const search = header.querySelector(':scope > [class*="searchSlot"], :scope > button:not([data-prts-organize])')
    if (button.parentElement !== header || button.nextElementSibling !== search) header.insertBefore(button, search)
    refresh()
  }
  return {
    sync, changed, dispose,
    get enabled() { return enabled },
    configure(preferences) {
      if (!getView || preferences.workspaceOrganizer === false) return dispose()
      close()
      clearNotice()
      presets = readWorkspacePresets(preferences.workspacePresets)
      presetsOnly = preferences.workspacePresetsOnly === true && presets.length > 0
      enabled = true
      document.addEventListener('click', rememberExpansion, true)
    },
  }
}
