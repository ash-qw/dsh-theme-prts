import { WORKSPACE_MODES, PROTECTIONS, DEFAULT_PROTECTIONS, RECENT_NOTE, protects, readWorkspacePresets, ruleLabel } from './workspace-rules.js'

export function workspacePresetMarkup() {
  return `<section data-prts-settings-group data-prts-preview-feature data-prts-workspace-settings>
    <div data-prts-preview-feature-heading>
      <h3 data-prts-settings-group-title>工作区整理</h3>
      <select data-prts-menu-select="workspaceOrganizerMode" aria-label="工作区整理模式" aria-describedby="prts-organizer-note">
        <option value="off">关闭</option>
        <option value="standard" selected>常规模式</option>
        <option value="presets" disabled>仅预设模式</option>
      </select>
    </div>
    <p data-prts-preview-setting-description id="prts-organizer-note"></p>
    <div data-prts-preset-manager>
      <header><h4 data-prts-settings-subtitle>我的预设</h4><button type="button" data-add aria-haspopup="dialog">＋ 新建预设</button></header>
      <small data-empty>新建预设后，即可选择「仅预设模式」。</small>
      <table aria-label="我的预设" hidden>
        <thead><tr><th>预设名称</th><th>整理方式</th><th>同时保留</th><th>操作</th></tr></thead>
        <tbody data-list></tbody>
      </table>
      <dialog data-prts-preset-editor data-window-drag-exclude aria-labelledby="prts-preset-title">
        <form>
          <header><strong id="prts-preset-title"></strong><button type="button" data-close aria-label="关闭预设编辑器">×</button></header>
          <label>预设名称<input name="title" autofocus required placeholder="例如：专注当前项目" maxlength="40"></label>
          <label>整理方式<select name="mode">${Object.entries(WORKSPACE_MODES).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
          <label data-time>最近使用时间（分钟）<input type="number" name="minutes" min="1" max="9007199254740991" step="1" required><small>${RECENT_NOTE}</small></label>
          <fieldset><legend>同时保留</legend>${Object.entries(PROTECTIONS).map(([id, label]) => `<label><input type="checkbox" name="${id}">${label}</label>`).join('')}</fieldset>
          <footer><button type="button" data-cancel>取消</button><button type="submit">保存预设</button></footer>
        </form>
      </dialog>
    </div>
  </section>`
}

export function mountWorkspacePresets(panel, onChange) {
  const mode = panel.querySelector('[data-prts-menu-select="workspaceOrganizerMode"]')
  const note = panel.querySelector('#prts-organizer-note')
  const manager = panel.querySelector('[data-prts-preset-manager]')
  const dialog = manager.querySelector('dialog')
  const form = dialog.querySelector('form')
  const field = form.elements
  const list = manager.querySelector('[data-list]')
  const add = manager.querySelector('[data-add]')
  let presets, editing
  function syncTime() {
    form.querySelector('[data-time]').hidden = field.minutes.disabled = field.mode.value !== 'recent'
    field.running.closest('label').hidden = field.mode.value === 'recent'
  }
  function edit(index) {
    editing = index
    form.querySelector('#prts-preset-title').textContent = presets[index] ? '编辑预设' : '新建预设'
    const rule = presets[index] ?? { ...DEFAULT_PROTECTIONS, mode: 'current' }
    field.title.value = rule.name ?? ''
    field.title.setCustomValidity('')
    field.mode.value = rule.mode
    field.minutes.value = rule.minutes ?? 30
    for (const key of Object.keys(PROTECTIONS)) field[key].checked = rule[key]
    syncTime()
    dialog.showModal()
    field.title.focus()
  }
  function close() {
    if (dialog.open) dialog.close()
    editing = undefined
  }
  function save(rows, focusIndex) {
    close()
    onChange('workspacePresets', JSON.stringify(rows))
    const target = list.rows[focusIndex]?.querySelector('[data-edit]') ?? add
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'nearest' })
  }
  add.onclick = () => edit(presets.length)
  form.querySelector('[data-cancel]').onclick = form.querySelector('[data-close]').onclick = close
  dialog.onkeydown = event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      event.preventDefault()
      close()
    }
  }
  dialog.oncancel = close
  field.mode.onchange = syncTime
  field.title.oninput = () => field.title.setCustomValidity('')
  form.onsubmit = event => {
    event.preventDefault()
    const name = field.title.value.trim()
    if (!name || presets.some((row, i) => i !== editing && row.name === name)) {
      field.title.setCustomValidity(name ? '此名称已使用' : '请输入预设名称')
      field.title.reportValidity()
      return
    }
    const rows = [...presets]
    const rule = { name, mode: field.mode.value }
    if (rule.mode === 'recent') rule.minutes = field.minutes.valueAsNumber
    for (const key of Object.keys(PROTECTIONS)) rule[key] = field[key].checked
    rows[editing] = rule
    save(rows, editing)
  }
  return preferences => {
    close()
    presets = readWorkspacePresets(preferences.workspacePresets)
    const only = preferences.workspacePresetsOnly && presets.length > 0
    mode.querySelector('[value="presets"]').disabled = !presets.length
    mode.value = preferences.workspaceOrganizer === false ? 'off' : only ? 'presets' : 'standard'
    manager.hidden = mode.value === 'off'
    if (manager.hidden) note.textContent = '隐藏侧栏整理按钮，保留已保存的预设。'
    else if (!only) note.textContent = '点击工作区搜索左侧的整理按钮，可选择常规操作或已保存的预设。'
    else note.textContent = presets.length === 1
      ? '点击整理按钮直接执行「' + presets[0].name + '」，不显示菜单。'
      : '整理菜单只显示已保存的预设。仅剩一个时，点击按钮直接执行。'
    manager.querySelector('[data-empty]').hidden = !!presets.length
    list.parentElement.hidden = !presets.length
    list.replaceChildren()
    presets.forEach((rule, index) => {
      const row = list.insertRow()
      row.innerHTML = `<th scope="row"><strong></strong></th><td></td><td></td><td>
        <button type="button" data-edit aria-haspopup="dialog" title="编辑"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m3 17 4-1L17 6l-3-3L4 13zM11 6l3 3"/></svg></button>
        <button type="button" data-remove title="删除"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6"/></svg></button>
      </td>`
      row.querySelector('strong').textContent = rule.name
      row.cells[1].textContent = ruleLabel(rule)
      const keep = row.cells[2]
      for (const [key, label] of Object.entries(PROTECTIONS)) {
        if (!protects(rule, key)) continue
        const tag = panel.ownerDocument.createElement('span')
        tag.textContent = key === 'unread' ? '未读' : label
        keep.append(tag)
      }
      if (!keep.childElementCount) keep.textContent = '不额外保留'
      const [change, remove] = row.querySelectorAll('button')
      change.setAttribute('aria-label', '编辑 ' + rule.name)
      remove.setAttribute('aria-label', '删除 ' + rule.name)
      change.onclick = () => edit(index)
      remove.onclick = () => save(presets.filter((_, i) => i !== index), Math.min(index, presets.length - 2))
    })
  }
}
