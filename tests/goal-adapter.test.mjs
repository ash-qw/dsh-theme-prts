import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createGoalAdapter } from '../src/client/goal-adapter.js'
import { createEmbeddedConversationAdapter } from '../src/client/embedded-conversation-adapter.js'

const markup = `<div data-goal-bar><div>
  <span><svg></svg></span><span>非アクティブな目標</span><span>Blocked Goal</span>
  <div><button></button><button aria-label="目標をクリア"><svg></svg></button><button></button></div>
</div></div>`
const translateGoal = key => ({
  'phase.active.disarmed': '非アクティブな目標', 'phase.active': '進行中の目標', 'action.clear': '目標をクリア',
})[key]
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function fixture(t) {
  const { window } = new JSDOM(`<main data-prts-region="operation"><section data-conversation-session="a">${markup}</section></main>`)
  const { document } = window
  const host = document.querySelector('section')
  const dock = host.firstElementChild
  const adapter = createGoalAdapter({ document, window, translateGoal })
  adapter.start()
  t.after(() => { adapter.dispose(); window.close() })
  const clear = dock.querySelector('button:nth-child(2)')
  clear.onclick = () => { clear.disabled = true }
  return { document, adapter, host, dock, bar: dock.firstElementChild, clear, exit: () => document.querySelector('[data-prts-goal-eject]') }
}

test('goal reads only the localized phase label and preserves it through editor errors', async t => {
  const { dock, bar, adapter } = fixture(t)
  assert.equal(dock.dataset.prtsGoalPhase, 'disarmed')
  bar.children[1].firstChild.data = '進行中の目標'
  await flush()
  assert.equal(dock.dataset.prtsGoalPhase, 'active')
  const display = bar.innerHTML
  bar.innerHTML = '<textarea></textarea><span role="alert">Blocked Goal</span><div><button></button><button></button></div>'
  await flush()
  assert.equal(dock.dataset.prtsGoalPhase, 'active')
  bar.innerHTML = display
  bar.children[1].textContent = 'new host phase'
  await flush()
  assert.equal(dock.dataset.prtsGoalPhase, 'unknown')
  adapter.dispose()
  assert.ok(!dock.hasAttribute('data-prts-goal-phase'))
})

test('goal ejects only a decorative card after the pending native clear removes its dock', async t => {
  const { dock, clear, bar, adapter, exit } = fixture(t)
  bar.insertAdjacentHTML('beforeend', '<span role="alert">Retry</span>')
  bar.getBoundingClientRect = () => ({ left: 304.5, top: bar.querySelector('[role="alert"]') ? 380 : 406 })
  clear.querySelector('svg').dispatchEvent(new clear.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }))
  bar.querySelector('[role="alert"]').remove()
  await flush()
  assert.equal(exit(), null)
  dock.remove()
  await flush()
  assert.equal(exit().getAttribute('aria-hidden'), 'true')
  assert.equal(exit().dataset.prtsGoalPhase, 'disarmed')
  assert.equal(exit().style.left, '304.5px')
  assert.equal(exit().style.top, '406px')
  assert.equal(exit().innerHTML, '')
  adapter.dispose()
  assert.equal(exit(), null)
})

for (const reason of ['error', 'session switch', 'replacement', 'unmount', 'completion']) {
  test(`goal never ejects for ${reason}`, async t => {
    const { dock, host, clear, bar, exit } = fixture(t)
    if (reason !== 'completion') clear.click()
    await flush()
    if (reason === 'error') {
      bar.insertAdjacentHTML('beforeend', '<span role="alert">Failed</span>')
      clear.disabled = false
      await flush()
    }
    if (reason === 'session switch') host.dataset.conversationSession = 'b'
    if (reason === 'replacement') host.insertAdjacentHTML('beforeend', markup)
    if (reason === 'unmount') host.remove()
    dock.remove()
    await flush()
    assert.equal(exit(), null)
  })
}

test('sidebar goal retains its phase when floated and releases markers on unmount', async t => {
  const { document } = fixture(t)
  const embedded = createEmbeddedConversationAdapter({ document, window: document.defaultView, translateGoal })
  embedded.start({ conversationStyle: 'native' })
  const sidebar = document.createElement('aside')
  sidebar.setAttribute('data-sidebar-chat', '')
  sidebar.innerHTML = markup
  document.body.append(sidebar)
  await flush()
  const dock = sidebar.firstElementChild
  assert.equal(dock.dataset.prtsGoalPhase, 'disarmed')
  const floating = document.createElement('div')
  document.body.append(floating)
  floating.append(sidebar)
  await flush()
  assert.equal(dock.dataset.prtsGoalPhase, 'disarmed')
  sidebar.remove()
  await flush()
  assert.ok(!dock.hasAttribute('data-prts-goal-phase'))
  embedded.dispose()
})
