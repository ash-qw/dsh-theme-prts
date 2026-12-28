import assert from 'node:assert/strict'
import test from 'node:test'
import { createDom, editorDom, manualFrames } from './helpers/dom.mjs'
import { createWorkspaceOrganizer } from '../src/client/workspace-organizer.js'
import { mountWorkspacePresets, workspacePresetMarkup } from '../src/client/workspace-presets.js'
import { DEFAULT_PREFERENCES, normalizePreferences } from '../src/client/preferences.js'
import {
  DEFAULT_PROTECTIONS, currentWorkspace, foldTargets, readWorkspacePresets, workspaceActivity, workspaceGroups,
} from '../src/client/workspace-rules.js'

const items = ['parent', 'child', 'busy', 'review', 'done', 'idle'].map(key => ({
  workspaceId: key, path: key === 'child' ? '/parent/child' : '/' + key, sessionIds: [key + '1'],
}))
const workspace = { phase: 'ready', items, archivedSessionIds: [] }
const tree = { groupBy: 'workspace-tree', groupExpansion: { child: true, busy: true, review: true, done: true, idle: true } }
const makeList = () => ({
  phase: 'ready',
  byId: {
    child1: { id: 'child1' },
    sub: { id: 'sub', origin: 'subagent', parentId: 'child1' },
    side: { id: 'side', origin: 'side', parentId: 'sub', retainedBy: { mainView: 1 } },
    busy1: { id: 'busy1' }, review1: { id: 'review1' }, done1: { id: 'done1' }, idle1: { id: 'idle1' },
  },
  projectionsBySession: { busy1: { values: { subagentCatalog: [{ id: 'worker' }] } } },
})
const makeStatuses = () => new Map([
  ['worker', { running: true }], ['review1', { pendingInteraction: { kind: 'approval' } }],
  ['done1', { completionUnread: true, completionFailed: true }],
])

test('workspace rules protect current ancestry, active agents and pending requests independently', () => {
  const list = makeList()
  const current = currentWorkspace(list, items)
  assert.equal(current, 'child')
  const data = {
    ...workspaceGroups(tree, items), current, activity: workspaceActivity(list, workspace, makeStatuses()),
    visits: new Map([['idle', 1], ['done', 0]]), now: 300000,
  }
  const rule = { ...DEFAULT_PROTECTIONS, mode: 'current' }
  assert.deepEqual(foldTargets(data, rule), ['done', 'idle'])
  assert.deepEqual(foldTargets(data, { ...rule, unread: true }), ['idle'])
  assert.deepEqual(foldTargets(data, { ...rule, mode: 'all' }), ['parent', 'child', 'done', 'idle'])
  assert.deepEqual(foldTargets(data, { mode: 'all' }), items.map(item => item.workspaceId))
  assert.deepEqual(foldTargets(data, { ...rule, mode: 'recent', minutes: 5 }), ['done'])
  assert.deepEqual(foldTargets(data, { mode: 'recent', minutes: -1 }), [])
  assert.deepEqual(foldTargets({ ...data, current: undefined }, rule), [])
  assert.equal(currentWorkspace(list, []), '')
  assert.equal(currentWorkspace({ byId: {} }, items), undefined)
  list.byId.child1.running = true
  data.activity = workspaceActivity(list, workspace, new Map())
  assert.deepEqual(foldTargets(data, { mode: 'all', running: true }), ['busy', 'review', 'done', 'idle'])
  assert.equal(workspaceActivity(list, { ...workspace, archivedSessionIds: ['child1'] }, null).running.size, 0)
})

test('workspace presets reject malformed values and render user-provided names as text', t => {
  const { window, document } = editorDom(t, workspacePresetMarkup())
  let prefs = DEFAULT_PREFERENCES
  const render = mountWorkspacePresets(document.body, (key, value) => {
    prefs = normalizePreferences({ ...prefs, [key]: value })
    render(prefs)
  })
  render(prefs)
  const form = document.querySelector('form')
  const field = form.elements
  document.querySelector('[data-add]').click()
  field.title.value = '<img src=x>'
  field.mode.value = 'recent'
  field.mode.dispatchEvent(new window.Event('change'))
  assert.equal(field.minutes.disabled, false)
  field.minutes.value = 45
  field.running.click()
  form.requestSubmit()
  assert.equal(document.querySelector('[data-list] strong').textContent, '<img src=x>')
  assert.equal(document.querySelector('img'), null)
  assert.deepEqual(readWorkspacePresets(prefs.workspacePresets), [
    { mode: 'recent', minutes: 45, name: '<img src=x>', running: false, pending: true, unread: false },
  ])
  document.querySelector('[data-list] button').click()
  field.mode.value = 'all'
  form.requestSubmit()
  assert.equal(readWorkspacePresets(prefs.workspacePresets)[0].mode, 'all')
  document.querySelector('[data-add]').click()
  field.title.value = '<img src=x>'
  form.requestSubmit()
  assert.equal(field.title.validity.customError, true)
  document.querySelector('[data-cancel]').click()
  render({ ...prefs, workspaceOrganizer: false })
  assert.ok(document.querySelector('[data-prts-preset-manager]').hidden)
  render(prefs)
  document.querySelector('[data-list] button:last-child').click()
  assert.equal(prefs.workspacePresets, '[]')
  for (const raw of ['{', 'null', '{}', '[null,{"name":"x","mode":"recent","minutes":0},{"name":"x","mode":"bad"}]']) {
    assert.deepEqual(readWorkspacePresets(raw), [])
  }
})

function setup(t) {
  const { window } = createDom(`<aside data-slot="sidebar.workspaces">
    <div data-sidebar-workspace-header><span>工作区</span><span data-prts-session-summary><button>1</button></span><div class="native_searchSlot"><button>搜索</button></div><div><button>选项</button></div></div>
    ${items.map(w => `<div data-row-key="workspace:${w.workspaceId}" aria-expanded="true"></div>`).join('')}
  </aside>`, { url: 'http://localhost' })
  const { document } = window
  const { advance } = manualFrames(window)
  const root = document.querySelector('aside')
  const source = { workspace, list: makeList(), statuses: makeStatuses() }
  const state = structuredClone(tree)
  const calls = []
  const view = {
    getSnapshot: () => state, subscribe: () => () => {},
    actions: { setGroupExpanded(id, expanded) {
      calls.push([id, expanded])
      state.groupExpansion[id] = expanded
    } },
  }
  const organizer = createWorkspaceOrganizer({ window, document, getView: () => view, getSources: () => source, queueScan() {} })
  t.after(() => { organizer.dispose(); window.close() })
  const configure = opts => { organizer.configure(opts); organizer.sync(root) }
  const find = selector => document.querySelector(selector)
  const open = () => find('[data-prts-organize]').click()
  configure(DEFAULT_PREFERENCES)
  return { window, source, advance, organizer, configure, state, calls, find, open, root }
}

test('menu counts follow protections, recompute at execution, and undo only the last batch', t => {
  const { source, advance, organizer, calls, find, open, state, root, configure } = setup(t)
  open()
  const current = () => find('[data-fold=current]')
  assert.equal(current().querySelector('output').textContent, '2')
  find('[name=unread]').click()
  assert.equal(current().querySelector('output').textContent, '1')
  source.statuses.set('idle1', { running: true })
  current().click()
  assert.deepEqual(calls, [])
  assert.ok(current().disabled)
  source.statuses.clear()
  organizer.changed()
  advance()
  current().click()
  assert.deepEqual(calls, ['busy', 'review', 'done', 'idle'].map(id => [id, false]))
  open()
  assert.ok(find('[name=unread]').checked)
  find('[data-undo]').click()
  assert.deepEqual(calls.slice(4), ['busy', 'review', 'done', 'idle'].map(id => [id, true]))
  open()
  assert.ok(find('[data-undo]').disabled)
  state.groupBy = 'flat'
  organizer.sync(root)
  assert.equal(find('[data-prts-organizer]'), null)
  assert.equal(find('[data-prts-organize]'), null)
  state.groupBy = 'workspace'
  configure({ workspaceOrganizer: false })
  assert.equal(find('[data-prts-organize]'), null)
})

test('recent menu observes a grace period, remembers departure, handles narrow screens and runs independent presets', t => {
  const { window, source, advance, organizer, configure, calls, find, open } = setup(t)
  window.innerWidth = 220
  const started = Date.now()
  t.mock.method(Date, 'now', () => started + 6 * 60000)
  source.list.byId = { ...source.list.byId, side: { id: 'side' }, idle1: { id: 'idle1', retainedBy: { mainView: 1 } } }
  organizer.changed()
  advance()
  open()
  find('[data-times]').click()
  assert.ok(find('[data-fold-main]').hidden)
  assert.equal(find('[data-fold="5"] output').textContent, '1')
  assert.ok(find('[data-fold="15"]').disabled)
  const input = find('[data-fold-times] input')
  input.value = '3'
  input.dispatchEvent(new window.Event('input'))
  find('[data-fold-times] form').requestSubmit()
  assert.deepEqual(calls, [['done', false]])
  configure({ workspacePresets: '[{"name":"全部","mode":"all","running":false,"pending":false}]' })
  open()
  find('[data-times]').click()
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
  assert.ok(find('[data-fold-times]').hidden)
  find('[data-fold=preset-0]').click()
  assert.deepEqual(calls.slice(1), ['parent', 'child', 'busy', 'review', 'idle'].map(id => [id, false]))
  open()
  window.document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }))
  assert.equal(find('[data-prts-organizer]'), null)
})

test('a single preset runs immediately in presets-only mode, reports no match and can be undone', t => {
  const { configure, open, find, calls, root, source } = setup(t)
  source.list.byId.idle1.running = true
  source.statuses.set('idle1', { running: false })
  configure({ workspacePresetsOnly: true, workspacePresets: '[{"name":"预设 1","mode":"current","unread":true}]' })
  const button = find('[data-prts-organize]')
  assert.equal(button.previousElementSibling, root.querySelector('[data-prts-session-summary]'))
  assert.equal(button.nextElementSibling, root.querySelector('.native_searchSlot'))
  assert.equal(button.hasAttribute('aria-haspopup'), false)
  assert.match(button.title, /预设 1/)
  open()
  assert.equal(find('[data-prts-organizer]'), null)
  assert.deepEqual(calls, [['idle', false]])
  find('[data-prts-organizer-notice] button').click()
  assert.deepEqual(calls.at(-1), ['idle', true])
  source.statuses.set('idle1', { running: true })
  open()
  assert.match(find('[data-prts-organizer-notice]').textContent, /保留条件/)
  assert.equal(calls.length, 2)
})

test('presets-only menus omit standard actions and use the selected session when mainView is missing', t => {
  const { configure, open, find, calls, root, source, window } = setup(t)
  source.list.byId = { ...source.list.byId, side: { id: 'side' } }
  const workspacePresets = '[{"name":"专注","mode":"current"},{"name":"全部","mode":"all"}]'
  configure({ workspacePresetsOnly: true, workspacePresets })
  open()
  assert.equal(find('[data-fold=all]'), null)
  assert.equal(find('[data-fold-times]'), null)
  assert.ok(find('[data-fold=preset-1]'))
  assert.match(find('[data-fold=preset-0] small').textContent, /打开一个会话/)
  assert.ok(find('[data-fold=preset-0]').disabled)
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
  assert.equal(find('[data-prts-organizer]'), null)
  root.insertAdjacentHTML('beforeend', '<div data-row-key="session:sub" aria-selected="true"></div>')
  open()
  find('[data-fold=preset-0]').click()
  assert.deepEqual(calls, [['done', false], ['idle', false]])
  configure({ workspacePresetsOnly: true, workspacePresets: '[]' })
  open()
  assert.ok(find('[data-fold=current]'))
  assert.equal(normalizePreferences({ workspacePresetsOnly: true, workspacePresets: '[]' }).workspacePresetsOnly, false)
})
