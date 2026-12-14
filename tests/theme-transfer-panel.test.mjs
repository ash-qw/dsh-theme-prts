import test from 'node:test'
import assert from 'node:assert/strict'
import { editorDom } from './helpers/dom.mjs'
import { DEFAULT_PREFERENCES } from '../src/client/preferences.js'
import { THEME_PACKAGE_LIMIT } from '../src/client/theme-transfer.js'
import { themeTransferMarkup, mountThemeTransfer } from '../src/client/theme-transfer-panel.js'

function panelFixture(t, transfer) {
  const dom = editorDom(t, `
    <button data-prts-transfer-open>主题文件</button>
    <section data-prts-settings-section id="editable"></section>
    <section data-prts-settings-section id="locked"></section>
    ${themeTransferMarkup()}`)
  const { window, document, get } = dom
  const editable = get('#editable'), locked = get('#locked')
  editable.inert = false
  locked.inert = true
  const mounted = mountThemeTransfer({ panel: document, window, transfer })
  dom.onCleanup(() => mounted.dispose())
  const control = name => get('[data-prts-transfer-' + name + ']')
  const section = get('[data-prts-transfer]')
  const finished = () => {
    assert.equal(section.getAttribute('aria-busy'), 'true')
    return new Promise(resolve => {
      const observer = new window.MutationObserver(() => {
        if (section.getAttribute('aria-busy') !== 'false') return
        observer.disconnect()
        resolve()
      })
      observer.observe(section, { attributes: true, attributeFilter: ['aria-busy'] })
    })
  }
  function select(text, size) {
    const file = new window.File([text], 'theme.prts-theme.json', { type: 'application/json' })
    if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
    const input = control('file')
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
    return finished()
  }
  control('open').click()
  return { ...dom, editable, locked, control, finished, select, dispose: mounted.dispose }
}

function exportFixture(t) {
  const downloads = []
  let start
  const ui = panelFixture(t, {
    export: (include, report, signal) => new Promise((resolve, reject) => start({ include, report, signal, resolve, reject })),
    download: value => downloads.push(value),
  })
  const begin = () => new Promise(resolve => {
    start = resolve
    ui.control('export').click()
  })
  return { ...ui, begin, downloads }
}

test('export reports progress and resets for a second attempt after success', async t => {
  const { begin, downloads, control, get, finished, editable, locked } = exportFixture(t)
  const card = get('[data-prts-transfer-card=export]')
  const first = await begin()
  assert.equal(first.include, true)
  assert.equal(editable.inert, true)
  assert.equal(control('progress').hidden, false)
  assert.equal(control('close').disabled, true)
  assert.equal(card.hasAttribute('data-prts-transfer-active'), true)
  first.report({ value: .5, label: '正在读取背景…' })
  assert.equal(control('bar').value, .45)
  first.resolve({ version: 1 })
  await finished()
  assert.deepEqual(downloads, [{ version: 1 }])
  assert.equal(control('bar').value, 1)
  assert.equal(card.hasAttribute('data-prts-transfer-active'), false)
  assert.equal(control('close').disabled, false)
  assert.equal(editable.inert, false)
  assert.equal(locked.inert, true)
  control('assets').checked = false
  const second = await begin()
  assert.equal(second.include, false)
  assert.equal(control('bar').hasAttribute('value'), false)
  second.reject(Error('模拟导出失败'))
  await finished()
  assert.equal(control('progress').hidden, true)
  assert.match(control('status').textContent, /模拟导出失败/)
  assert.equal(control('export').disabled, false)
})

test('cancel keeps the dialog busy until the operation settles and never downloads a cancelled export', async t => {
  const { begin, downloads, control, key, finished, document } = exportFixture(t)
  const job = await begin()
  assert.equal(control('stop').disabled, false)
  control('stop').click()
  assert.equal(job.signal.aborted, true)
  assert.equal(control('stop').disabled, true)
  assert.equal(control('close').disabled, true)
  key(control('dialog'), 'Escape')
  assert.equal(control('dialog').open, true)
  job.resolve({})
  await finished()
  assert.equal(downloads.length, 0)
  assert.match(control('status').textContent, /已取消/)
  assert.equal(control('close').disabled, false)
  assert.equal(control('stop').hidden, true)
  key(control('dialog'), 'Escape')
  assert.equal(control('dialog').open, false)
  assert.equal(document.activeElement, control('open'))
  assert.equal(control('open').getAttribute('aria-expanded'), 'false')
})

test('picker cancellation clears the active import card', t => {
  const { window, control, get } = panelFixture(t, {})
  const card = get('[data-prts-transfer-card=import]')
  control('choose').click()
  assert.equal(card.hasAttribute('data-prts-transfer-active'), true)
  control('file').dispatchEvent(new window.Event('cancel', { bubbles: true }))
  assert.equal(card.hasAttribute('data-prts-transfer-active'), false)
})

const pack = { format: 'prts-theme', version: 1, preferences: { version: DEFAULT_PREFERENCES.version, enabled: true, futureSetting: 1 } }

test('reading a real file previews discarded fields, requires confirmation and retains a failed import for retry', async t => {
  const calls = []
  const { control, select, finished } = panelFixture(t, {
    async import(value) {
      calls.push(value)
      if (calls.length === 1) throw Error('远端版本已更新')
      this.hasBackup = true
    },
    async restore() { calls.push('restore') },
  })
  await select(JSON.stringify(pack))
  assert.deepEqual(calls, [])
  assert.equal(control('preview').hidden, false)
  assert.match(control('summary').textContent, /1 项主题设置/)
  assert.equal(control('compatibility').hidden, false)
  assert.match(control('compatibility').textContent, /futureSetting/)
  control('apply').click()
  await finished()
  assert.match(control('status').textContent, /远端版本已更新/)
  assert.equal(control('preview').hidden, false)
  control('apply').click()
  await finished()
  assert.deepEqual(calls, [pack, pack])
  assert.equal(control('preview').hidden, true)
  assert.equal(control('recovery').hidden, false)
  control('restore').click()
  await finished()
  assert.deepEqual(calls, [pack, pack, 'restore'])
  assert.match(control('status').textContent, /已恢复/)
})

test('invalid replacements and cancelled previews cannot apply the previous file', async t => {
  const calls = []
  const { control, select } = panelFixture(t, { import: value => calls.push(value) })
  await select(JSON.stringify(pack))
  await select('{')
  assert.match(control('status').textContent, /JSON/)
  assert.equal(control('preview').hidden, true)
  assert.equal(control('compatibility').hidden, true)
  control('apply').click()
  await select('{}')
  assert.match(control('status').textContent, /格式或版本/)
  await select('small', THEME_PACKAGE_LIMIT + 1)
  assert.match(control('status').textContent, /160 MB/)
  await select(JSON.stringify(pack))
  control('cancel').click()
  assert.equal(control('preview').hidden, true)
  assert.equal(control('progress').hidden, true)
  control('apply').click()
  assert.deepEqual(calls, [])
})

test('unmount cancels work and releases only settings it locked', async t => {
  const { control, dispose, editable, locked, begin } = exportFixture(t)
  assert.equal(locked.inert, true)
  const job = await begin()
  dispose()
  assert.equal(job.signal.aborted, true)
  assert.equal(control('dialog').open, false)
  assert.equal(control('open').getAttribute('aria-expanded'), 'false')
  assert.equal(editable.inert, false)
  assert.equal(locked.inert, true)
  job.reject(Error('cancelled'))
})
