import assert from 'node:assert/strict'
import test from 'node:test'
import { editorDom } from './helpers/dom.mjs'
import { mountPageControls } from '../src/client/page-controls.js'

const markup = `<dialog open><label class="row">效果
<select aria-label="效果" aria-describedby="info" tabindex="3" aria-hidden="false">
  <option value="a" data-description="说明 A">选项 A</option>
  <option value="b" disabled>选项 B</option>
  <option value="c" data-description="说明 C">选项 C</option>
</select></label><label>颜色<input aria-label="标记" type="color" data-prts-setting-color value="#123456"></label>
<span id="info">帮助</span></dialog><button id="outside">外部</button>`

function mount(t) {
  const dom = editorDom(t, markup)
  const { window, get } = dom
  const panel = get('dialog'), select = get('select'), color = get('input')
  const changes = [], previews = []
  window.HTMLElement.prototype.showPopover = function() { this.hidden = false }
  window.HTMLElement.prototype.hidePopover = function() { this.hidden = true }
  for (const name of ['input', 'change']) {
    panel.addEventListener(name, event => changes.push([event.type, event.target.value]))
  }
  const controls = mountPageControls({ window, panel, onColorPreview: (control, draft) => previews.push([control, draft]) })
  dom.onCleanup(() => controls.dispose())
  return { ...dom, panel, select, color, changes, previews, controls,
    button: get('[role=combobox]'), picker: get('.prts-page-color') }
}

test('native fields remain usable when the host has no popover implementation', t => {
  const { window, get } = editorDom(t, markup)
  const panel = get('dialog'), before = panel.outerHTML
  const controls = mountPageControls({ panel, window })
  assert.equal(panel.outerHTML, before)
  controls.dispose()
})

test('a keyboard selection skips disabled options and emits one input/change pair', async t => {
  const { window, get, select, button, changes, key, document } = mount(t)
  assert.equal(button.textContent, '选项 A')
  button.focus()
  assert.equal(get('[role=tooltip]').textContent, '说明 A')
  assert.equal(button.getAttribute('aria-describedby'), get('[role=tooltip]').id)
  key(button, 'ArrowDown')
  const list = get('[role=listbox]')
  assert.equal(button.getAttribute('aria-controls'), list.id)
  assert.equal(document.activeElement.textContent, '选项 A')
  key(document.activeElement, 'ArrowDown')
  assert.equal(document.activeElement.textContent, '选项 C')
  key(document.activeElement, 'Home')
  assert.equal(document.activeElement.textContent, '选项 A')
  key(document.activeElement, 'End')
  document.activeElement.click()
  assert.equal(select.value, 'c')
  assert.deepEqual(changes, [['input', 'c'], ['change', 'c']])
  assert.equal(document.activeElement, button)
  assert.equal(button.getAttribute('aria-describedby'), 'info')
  assert.equal(get('[role=listbox]'), null)
  assert.equal(button.textContent, '选项 C')
  select.selectedIndex = 0
  select.dispatchEvent(new window.Event('change'))
  assert.equal(button.textContent, '选项 A')
  assert.equal(changes.length, 2)
  button.click()
  select.disabled = true
  await Promise.resolve()
  assert.equal(button.disabled, true)
  assert.equal(get('[role=listbox]'), null)
  select.disabled = false
  await Promise.resolve()
  button.click()
  window.dispatchEvent(new window.Event('resize'))
  assert.equal(button.getAttribute('aria-expanded'), 'false')
})

test('color drafts preview locally, invalid text cannot commit and Escape restores the previous value', t => {
  const { window, get, key, color, picker, changes, previews, document } = mount(t)
  const edit = (element, value) => {
    element.value = value
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  picker.click()
  const hex = get('[data-prts-color-hex]')
  assert.equal(document.activeElement, hex)
  edit(hex, '#bad')
  assert.equal(hex.getAttribute('aria-invalid'), 'true')
  assert.equal(get('[data-prts-color-apply]').disabled, true)
  edit(hex, '00FF44')
  assert.deepEqual(previews.at(-1), [color, '#00ff44'])
  assert.equal(color.value, '#123456')
  key(hex, 'Escape')
  assert.deepEqual(previews.at(-1), [color, undefined])
  assert.deepEqual(changes, [])
  assert.equal(document.activeElement, picker)
  picker.click()
  edit(get('[data-prts-color-channel-index="0"]'), '255')
  assert.equal(get('[data-prts-color-hex]').value, '#FF3456')
  get('[data-prts-color-apply]').click()
  assert.equal(picker.style.getPropertyValue('--sample'), '#ff3456')
  assert.deepEqual(changes, [['input', '#ff3456'], ['change', '#ff3456']])
  picker.click()
  get('#outside').focus()
  assert.equal(get('.prts-page-popup'), null)
  assert.equal(color.value, '#ff3456')
  color.value = '#feabc0'
  assert.equal(picker.title, '#FEABC0')
  assert.equal(changes.length, 2)
})

test('scroll only dismisses a moved anchor and disposal restores host labels, attributes and value semantics', t => {
  const { controls, window, document, get, select, button, changes } = mount(t)
  let top = 10
  button.getBoundingClientRect = () => ({ top, left: 5, width: 72, bottom: top + 20 })
  button.click()
  const scroll = () => document.dispatchEvent(new window.Event('scroll'))
  scroll()
  assert.ok(get('[role=listbox]'))
  top++
  scroll()
  assert.equal(get('[role=listbox]'), null)
  button.click()
  controls.dispose()
  assert.equal(get('.prts-page-popup, .prts-page-control, [role=tooltip]'), null)
  assert.equal(select.parentNode, get('label.row'))
  assert.equal(select.getAttribute('aria-hidden'), 'false')
  assert.equal(select.tabIndex, 3)
  assert.equal(select.getAttribute('aria-describedby'), 'info')
  assert.equal(Object.hasOwn(select, 'value'), false)
  select.value = 'c'
  assert.equal(select.value, 'c')
  assert.deepEqual(changes, [])
})
