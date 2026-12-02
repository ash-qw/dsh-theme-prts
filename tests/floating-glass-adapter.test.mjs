import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import test from 'node:test'

import { createFloatingGlassAdapter } from '../src/client/floating-glass-adapter.js'

function flush(window) {
  return new Promise(resolve => window.setTimeout(resolve, 0))
}

test('classifies body portals while leaving embedded application dialogs alone', async () => {
  const dom = new JSDOM([
    '<!doctype html><html><body>',
    '<main id="app"><div role="dialog" aria-modal="true" data-settings-page>设置</div></main>',
    '<div role="menu" class="_portal_runtime">',
    '<button role="menuitem">重命名</button>',
    '<button role="menuitem" class="_danger_runtime">删除</button>',
    '</div>',
    '<div role="presentation"><section role="dialog" aria-modal="true">',
    '<input class="_renameInput_runtime">',
    '<button class="_deleteAction_runtime">删除</button>',
    '</section></div>',
    '</body></html>',
  ].join(''), { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()

  const menu = document.querySelector('body > [role="menu"]')
  const dialog = document.querySelector('body > [role="presentation"] [role="dialog"]')
  assert.equal(menu.dataset.prtsFloatingGlass, 'menu')
  assert.equal(menu.querySelectorAll('[data-prts-floating-item]').length, 2)
  assert.ok(menu.querySelector('._danger_runtime').hasAttribute('data-prts-floating-danger'))
  assert.equal(dialog.dataset.prtsFloatingGlass, 'dialog')
  assert.ok(dialog.querySelector('input').hasAttribute('data-prts-floating-input'))
  assert.ok(dialog.querySelector('._deleteAction_runtime').hasAttribute('data-prts-floating-danger'))
  assert.ok(dialog.parentElement.hasAttribute('data-prts-floating-scrim'))
  assert.equal(document.querySelector('[data-settings-page]').hasAttribute('data-prts-floating-glass'), false)

  const listbox = document.createElement('div')
  listbox.setAttribute('role', 'listbox')
  listbox.innerHTML = '<button role="option">模型</button>'
  document.body.appendChild(listbox)
  await flush(dom.window)
  assert.equal(listbox.dataset.prtsFloatingGlass, 'listbox')

  adapter.dispose()
  assert.equal(document.querySelector('[data-prts-floating-glass]'), null)
  assert.equal(document.querySelector('[data-prts-floating-item]'), null)
  assert.equal(document.querySelector('[data-prts-floating-scrim]'), null)
})

test('restores the settings shell inside the host document portal', async () => {
  const dom = new JSDOM('<body><div data-document-portal data-plugin="@deepseek-ai/dsh-client-ui-settings-general"></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const portal = document.querySelector('[data-document-portal]')
  portal.innerHTML = [
    '<div role="presentation"><section role="dialog" aria-modal="true" data-shortcut-modal="settings" style="border-radius:18px;box-shadow:0 4px 8px #000">',
    '<div><span data-slot="settings.header"></span></div>',
    '<nav><div><button aria-current="true">P.R.T.S.</button></div></nav>',
    '<div><button data-slot="settings.close"></button></div>',
    '<div><div><section data-slot="settings.section"><input></section></div></div>',
    '</section></div>',
  ].join('')
  await flush(dom.window)
  const shell = portal.querySelector('[data-shortcut-modal="settings"]')
  assert.equal(shell.dataset.prtsFloatingGlass, 'dialog')
  assert.equal(shell.dataset.prtsSettingsShell, '')
  assert.equal(shell.querySelectorAll('[data-prts-settings-jacket]').length, 1)
  assert.equal(shell.querySelector('input').hasAttribute('data-prts-floating-input'), false)
  portal.remove()
  await flush(dom.window)
  assert.equal(shell.hasAttribute('data-prts-settings-shell'), false)
  adapter.dispose()
  dom.window.close()
})

test('native material shells keep menu treatment without requiring a menu ARIA role', async () => {
  const dom = new JSDOM([
    '<!doctype html><html><body>',
    '<main><div data-menu-material="translucent" role="dialog" data-embedded>内嵌内容</div></main>',
    '<div data-menu-material="translucent" role="dialog" data-subagent-panel><div role="tree"><div role="treeitem">子智能体</div></div></div>',
    '<div data-menu-material="translucent" data-roleless><button role="menuitem">操作</button></div>',
    '<div role="presentation"><div data-menu-material="translucent" role="listbox" data-native-list><div role="option">选项</div></div></div>',
    '<div role="dialog" data-unrelated>非模态业务内容</div>',
    '</body></html>',
  ].join(''), { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const panel = document.querySelector('[data-subagent-panel]')
  for (const selector of ['[data-subagent-panel]', '[data-roleless]', '[data-native-list]']) {
    assert.equal(document.querySelector(selector).dataset.prtsFloatingGlass, 'menu')
  }
  assert.equal(panel.getAttribute('role'), 'dialog')
  assert.equal(panel.hasAttribute('aria-modal'), false)
  assert.equal(panel.querySelector('[role="treeitem"]').hasAttribute('data-prts-floating-item'), false)
  assert.equal(document.querySelector('[data-embedded]').hasAttribute('data-prts-floating-glass'), false)
  assert.equal(document.querySelector('[data-unrelated]').hasAttribute('data-prts-floating-glass'), false)
  assert.equal(document.querySelector('[data-roleless] button').dataset.prtsFloatingItem, '')
  assert.equal(document.querySelector('[data-native-list] [role="option"]').dataset.prtsFloatingItem, '')
  panel.remove()
  await flush(dom.window)
  assert.equal(panel.hasAttribute('data-prts-floating-glass'), false)
  document.body.append(panel)
  await flush(dom.window)
  assert.equal(panel.dataset.prtsFloatingGlass, 'menu')
  adapter.dispose()
  assert.equal(panel.hasAttribute('data-prts-floating-glass'), false)
  dom.window.close()
})

test('native wrapped inputs keep their own layout while standalone popup inputs remain themed', async () => {
  const dom = new JSDOM('<body><div role="menu"><span class="_wrap_fixture_1"><input class="_input_fixture_25" role="searchbox"></span><span class="custom-wrap"><input class="_input_fixture_25"></span><input aria-label="Standalone"></div></body>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  try {
    adapter.start()
    const menu = document.querySelector('[role="menu"]')
    const search = menu.querySelector('[role="searchbox"]')
    const wrapper = search.parentElement
    assert.equal(search.hasAttribute('data-prts-floating-input'), false)
    assert.ok(menu.querySelector('.custom-wrap input').hasAttribute('data-prts-floating-input'))
    assert.ok(menu.querySelector('[aria-label="Standalone"]').hasAttribute('data-prts-floating-input'))
    menu.append(search)
    await flush(dom.window)
    assert.ok(search.hasAttribute('data-prts-floating-input'))
    wrapper.append(search)
    await flush(dom.window)
    assert.equal(search.hasAttribute('data-prts-floating-input'), false)
    adapter.dispose()
    assert.equal(document.querySelector('[data-prts-floating-input], [data-prts-floating-glass]'), null)
  } finally {
    adapter.dispose()
    dom.window.close()
  }
})

test('popup checkboxes and radios retain native geometry while text fields remain themed', async () => {
  const dom = new JSDOM('<body><div role="dialog" aria-modal="true"><label><input type="checkbox">风险确认</label><input type="radio"><input type="text"></div></body>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  try {
    adapter.start()
    const checkbox = document.querySelector('[type="checkbox"]')
    const radio = document.querySelector('[type="radio"]')
    const text = document.querySelector('[type="text"]')
    assert.equal(checkbox.hasAttribute('data-prts-floating-input'), false)
    assert.equal(radio.hasAttribute('data-prts-floating-input'), false)
    assert.equal(text.hasAttribute('data-prts-floating-input'), true)
    text.type = 'checkbox'
    await flush(dom.window)
    assert.equal(text.hasAttribute('data-prts-floating-input'), false)
    text.type = 'text'
    await flush(dom.window)
    assert.equal(text.hasAttribute('data-prts-floating-input'), true)
    assert.equal(checkbox.checked, false)
    checkbox.click()
    assert.equal(checkbox.checked, true)
    adapter.dispose()
    assert.equal(document.querySelector('[data-prts-floating-input]'), null)
  } finally {
    adapter.dispose()
    dom.window.close()
  }
})

for (const slot of ['settings.section', 'settings.plugins.tab']) {
  test(`preserves embedded ${slot} controls while adapting independent nested popups`, async () => {
    const dom = new JSDOM('<body><div role="presentation"><div role="dialog" aria-modal="true"><div data-slot="' + slot + '"></div></div></div></body>', { pretendToBeVisual: true })
    const { document } = dom.window
    const dialog = document.querySelector('[role="dialog"]')
    const section = document.querySelector('[data-slot]')
    section.innerHTML = '<span><input placeholder="搜索插件"></span><textarea></textarea><select><option>选项</option></select><button class="host_deleteAction">删除页面记录</button>'
    const adapter = createFloatingGlassAdapter({ document, window: dom.window })
    adapter.start()
    assert.equal(dialog.dataset.prtsFloatingGlass, 'dialog')
    assert.ok(dialog.parentElement.hasAttribute('data-prts-floating-scrim'))
    assert.equal(section.querySelector('[data-prts-floating-input], [data-prts-floating-danger], [data-prts-floating-item]'), null)

    const popup = document.createElement('div')
    popup.setAttribute('role', 'dialog')
    popup.setAttribute('aria-modal', 'true')
    popup.innerHTML = '<input aria-label="重命名"><button class="host_deleteAction">删除</button><div role="menu"><button role="menuitem">操作</button></div>'
    section.append(popup)
    await flush(dom.window)
    assert.equal(popup.dataset.prtsFloatingGlass, 'dialog')
    assert.ok(popup.querySelector('input').hasAttribute('data-prts-floating-input'))
    assert.ok(popup.querySelector('.host_deleteAction').hasAttribute('data-prts-floating-danger'))
    assert.ok(popup.querySelector('[role="menuitem"]').hasAttribute('data-prts-floating-item'))

    section.insertAdjacentHTML('afterbegin', '<input aria-label="动态搜索"><textarea aria-label="动态正文"></textarea>')
    await flush(dom.window)
    assert.equal(section.querySelector('[aria-label="动态搜索"]').hasAttribute('data-prts-floating-input'), false)
    assert.equal(section.querySelector('[aria-label="动态正文"]').hasAttribute('data-prts-floating-input'), false)
    adapter.dispose()
    assert.equal(document.querySelector('[data-prts-floating-glass], [data-prts-floating-input], [data-prts-floating-item]'), null)
    dom.window.close()
  })
}

test('reclassifies controls moved between dialog forms and embedded settings pages', async () => {
  const dom = new JSDOM('<body><div role="dialog" aria-modal="true"><input><button class="host_deleteAction">删除</button><div data-slot="settings.section"></div></div></body>', { pretendToBeVisual: true })
  const { document } = dom.window
  const dialog = document.querySelector('[role="dialog"]')
  const input = dialog.querySelector('input')
  const button = dialog.querySelector('button')
  const section = dialog.querySelector('[data-slot]')
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  assert.ok(input.hasAttribute('data-prts-floating-input'))
  assert.ok(button.hasAttribute('data-prts-floating-danger'))
  section.append(input, button)
  await flush(dom.window)
  assert.equal(input.hasAttribute('data-prts-floating-input'), false)
  assert.equal(button.hasAttribute('data-prts-floating-danger'), false)
  dialog.append(input, button)
  await flush(dom.window)
  assert.ok(input.hasAttribute('data-prts-floating-input'))
  assert.ok(button.hasAttribute('data-prts-floating-danger'))
  adapter.dispose()
  dom.window.close()
})

test('preserves explicit opt-outs and complete third-party materials', () => {
  const dom = new JSDOM([
    '<!doctype html><html><body>',
    '<div data-plugin="third-party" role="menu" ',
    'style="border-radius:18px;box-shadow:0 12px 30px #000;background-image:linear-gradient(#222,#111)">',
    '<button role="menuitem">自定义菜单</button></div>',
    '<div class="_portal_plain" data-plugin="plain-third-party" role="menu">',
    '<button role="menuitem">普通方框菜单</button></div>',
    '<div data-prts-preserve-popup-style role="dialog" aria-modal="true">明确保留</div>',
    '</body></html>',
  ].join(''), { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()

  const custom = document.querySelector('[data-plugin="third-party"]')
  assert.equal(custom.hasAttribute('data-prts-floating-glass'), false)
  assert.equal(custom.dataset.prtsFloatingPreserved, 'custom')
  const plain = document.querySelector('[data-plugin="plain-third-party"]')
  assert.equal(plain.dataset.prtsFloatingGlass, 'menu')
  const optedOut = document.querySelector('[data-prts-preserve-popup-style]')
  assert.equal(optedOut.hasAttribute('data-prts-floating-glass'), false)

  adapter.dispose()
  assert.equal(custom.hasAttribute('data-prts-floating-preserved'), false)
})

test('releases removed portals and classifies the same portal again when reinserted', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const portal = document.createElement('div')
  portal.setAttribute('role', 'menu')
  portal.innerHTML = '<button role="menuitem">操作</button>'
  document.body.append(portal)
  await flush(dom.window)
  assert.equal(portal.dataset.prtsFloatingGlass, 'menu')

  portal.remove()
  await flush(dom.window)
  assert.equal(portal.hasAttribute('data-prts-floating-glass'), false)
  assert.equal(portal.firstElementChild.hasAttribute('data-prts-floating-item'), false)

  document.body.append(portal)
  await flush(dom.window)
  assert.equal(portal.dataset.prtsFloatingGlass, 'menu')
  assert.equal(portal.firstElementChild.hasAttribute('data-prts-floating-item'), true)
  adapter.dispose()
})

test('restarts classification of surviving portals and releases preserved classifications', () => {
  const dom = new JSDOM('<body><div role="menu"><button role="menuitem">操作</button></div><div role="dialog" aria-modal="true" data-prts-preserve-popup-style>自定义</div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  const menu = document.querySelector('[role="menu"]')
  const dialog = document.querySelector('[role="dialog"]')
  for (let cycle = 0; cycle < 3; cycle++) {
    adapter.start()
    adapter.start()
    assert.equal(menu.dataset.prtsFloatingGlass, 'menu')
    assert.ok(menu.firstElementChild.hasAttribute('data-prts-floating-item'))
    if (cycle > 0) assert.equal(dialog.dataset.prtsFloatingGlass, 'dialog')
    adapter.dispose()
    adapter.dispose()
    assert.equal(document.querySelector('[data-prts-floating-glass], [data-prts-floating-item]'), null)
    dialog.removeAttribute('data-prts-preserve-popup-style')
  }
  dom.window.close()
})

test('classifies dynamic menu contents, submenus and changing danger states', async () => {
  const dom = new JSDOM('<body><div role="menu" data-menu-material="translucent"><button role="menuitem">操作</button></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  const menu = document.querySelector('[role="menu"]')
  adapter.start()
  const group = document.createElement('div')
  group.innerHTML = '<button role="menuitem" data-danger="true">删除</button><div role="menu" data-menu-material="translucent"><button role="menuitem">子菜单</button><input></div>'
  menu.append(group)
  await flush(dom.window)
  const item = group.firstElementChild
  const submenu = group.querySelector('[role="menu"]')
  assert.ok(item.hasAttribute('data-prts-floating-item'))
  assert.ok(item.hasAttribute('data-prts-floating-danger'))
  assert.equal(submenu.dataset.prtsFloatingGlass, 'menu')
  assert.ok(submenu.hasAttribute('data-prts-floating-nested'))
  assert.ok(submenu.querySelector('button').hasAttribute('data-prts-floating-item'))
  assert.ok(submenu.querySelector('input').hasAttribute('data-prts-floating-input'))
  item.removeAttribute('data-danger')
  await flush(dom.window)
  assert.equal(item.hasAttribute('data-prts-floating-danger'), false)
  item.className = 'host_danger_runtime'
  await flush(dom.window)
  assert.ok(item.hasAttribute('data-prts-floating-danger'))
  item.className = 'host_danger extra-class'
  await flush(dom.window)
  assert.ok(item.hasAttribute('data-prts-floating-danger'))
  item.className = 'host_dangerous extra-class'
  await flush(dom.window)
  assert.equal(item.hasAttribute('data-prts-floating-danger'), false)
  item.setAttribute('role', 'presentation')
  item.className = ''
  await flush(dom.window)
  assert.equal(item.hasAttribute('data-prts-floating-item'), false)
  assert.equal(item.hasAttribute('data-prts-floating-danger'), false)
  group.remove()
  await flush(dom.window)
  assert.equal(group.querySelector('[data-prts-floating-glass], [data-prts-floating-item], [data-prts-floating-input]'), null)
  menu.append(group)
  await flush(dom.window)
  assert.equal(submenu.dataset.prtsFloatingGlass, 'menu')
  adapter.dispose()
  dom.window.close()
})

test('observes initially empty portal containers but not embedded application subtrees', async () => {
  const dom = new JSDOM('<body><main><div role="dialog" aria-modal="true"></div></main><div data-floating-ui-portal></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  document.querySelector('[data-floating-ui-portal]').innerHTML = '<section role="menu"><button role="menuitem">操作</button></section>'
  document.querySelector('main').insertAdjacentHTML('beforeend', '<div role="menu"><button role="menuitem">内嵌</button></div>')
  await flush(dom.window)
  assert.equal(document.querySelector('[data-floating-ui-portal] [role="menu"]').dataset.prtsFloatingGlass, 'menu')
  assert.equal(document.querySelector('main [data-prts-floating-glass], main [data-prts-floating-item]'), null)
  adapter.dispose()
  dom.window.close()
})

test('does not add a second popup surface to content lists inside native material shells', async () => {
  const dom = new JSDOM('<body><div role="menu" data-menu-material="translucent"></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const list = document.createElement('div')
  list.setAttribute('role', 'menu')
  list.innerHTML = '<button role="menuitem">模型</button>'
  document.body.firstElementChild.append(list)
  await flush(dom.window)
  assert.equal(list.hasAttribute('data-prts-floating-glass'), false)
  assert.ok(list.firstElementChild.hasAttribute('data-prts-floating-item'))
  adapter.dispose()
  dom.window.close()
})

test('leaves dynamically added third-party custom submenus and opt-out subtrees untouched', async () => {
  const dom = new JSDOM('<body><div role="menu" data-menu-material="translucent"></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const menu = document.body.firstElementChild
  menu.innerHTML = '<div role="menu" data-plugin="third-party" style="border-radius:18px;box-shadow:0 4px 8px #000"><button role="menuitem">自定义</button></div><div data-prts-preserve-popup-style><div role="menu"><button role="menuitem">保留</button></div></div>'
  await flush(dom.window)
  const custom = menu.querySelector('[data-plugin]')
  assert.equal(custom.dataset.prtsFloatingPreserved, 'custom')
  custom.insertAdjacentHTML('beforeend', '<button role="menuitem">稍后新增</button>')
  await flush(dom.window)
  assert.equal(custom.querySelector('[data-prts-floating-item]'), null)
  assert.equal(menu.querySelector('[data-prts-preserve-popup-style] [data-prts-floating-glass], [data-prts-preserve-popup-style] [data-prts-floating-item]'), null)
  adapter.dispose()
  assert.equal(custom.hasAttribute('data-prts-floating-preserved'), false)
  dom.window.close()
})

test('classifies initially hidden popups when shown and dynamic dialog inputs', async () => {
  const dom = new JSDOM('<body><div role="menu" hidden><button role="menuitem">操作</button></div><div role="dialog" aria-modal="true" style="display:none"></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  adapter.start()
  const menu = document.querySelector('[role="menu"]')
  const dialog = document.querySelector('[role="dialog"]')
  assert.equal(document.querySelector('[data-prts-floating-glass]'), null)
  menu.hidden = false
  dialog.style.display = ''
  dialog.innerHTML = '<input><button class="host_deleteAction">删除</button>'
  await flush(dom.window)
  assert.equal(menu.dataset.prtsFloatingGlass, 'menu')
  assert.equal(dialog.dataset.prtsFloatingGlass, 'dialog')
  assert.ok(dialog.querySelector('input').hasAttribute('data-prts-floating-input'))
  assert.ok(dialog.querySelector('button').hasAttribute('data-prts-floating-danger'))
  adapter.dispose()
  dom.window.close()
})

test('disconnects content observers on dispose and can start again after later DOM changes', async () => {
  const dom = new JSDOM('<body><div role="menu"></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  const menu = document.querySelector('[role="menu"]')
  adapter.start()
  adapter.dispose()
  menu.innerHTML = '<button role="menuitem">稍后新增</button>'
  await flush(dom.window)
  assert.equal(menu.querySelector('[data-prts-floating-item]'), null)
  adapter.start()
  assert.ok(menu.firstElementChild.hasAttribute('data-prts-floating-item'))
  adapter.dispose()
  dom.window.close()
})

test('does not rescan popup ancestors for positioning changes or unrelated application mutations', async () => {
  const dom = new JSDOM('<body><main></main><div role="menu"><button role="menuitem">操作</button></div></body>')
  const { document } = dom.window
  const adapter = createFloatingGlassAdapter({ document, window: dom.window })
  const menu = document.querySelector('[role="menu"]')
  adapter.start()
  let scans = 0
  const querySelectorAll = menu.querySelectorAll.bind(menu)
  menu.querySelectorAll = selector => { scans++; return querySelectorAll(selector) }
  menu.style.transform = 'translateX(10px)'
  menu.firstElementChild.style.color = 'red'
  document.querySelector('main').innerHTML = '<div role="menu"><button role="menuitem">内嵌</button></div>'
  const item = document.createElement('button')
  item.setAttribute('role', 'menuitem')
  menu.append(item)
  await flush(dom.window)
  assert.ok(item.hasAttribute('data-prts-floating-item'))
  assert.equal(scans, 0)
  assert.equal(document.querySelector('main [data-prts-floating-glass]'), null)
  adapter.dispose()
  dom.window.close()
})

test('does not observe animated theme corner or click ripple popovers', async () => {
  const dom = new JSDOM('<body><div data-prts-body-target-frame popover="manual" aria-hidden="true"></div><div data-prts-body-target-ghost popover="manual" aria-hidden="true"></div><span data-prts-click-ripple popover="manual" aria-hidden="true"><span></span></span><canvas data-prts-ripple-interference popover="manual" aria-hidden="true"></canvas></body>')
  const observed = []
  const Observer = dom.window.MutationObserver
  dom.window.MutationObserver = class extends Observer {
    observe(target, options) {
      observed.push(target)
      super.observe(target, options)
    }
  }
  const adapter = createFloatingGlassAdapter({ document: dom.window.document, window: dom.window })
  adapter.start()
  const ripple = dom.window.document.createElement('span')
  ripple.setAttribute('data-prts-click-ripple', '')
  ripple.setAttribute('popover', 'manual')
  dom.window.document.body.append(ripple)
  await flush(dom.window)
  assert.deepEqual(observed, [dom.window.document.body])
  adapter.dispose()
  dom.window.close()
})
