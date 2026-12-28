import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createComposerGlassSurface } from '../src/client/composer-glass-surface.js'

const surfaceSelector = ':scope > [data-prts-composer-glass-surface]'
const activeAttribute = 'data-prts-composer-glass-active'

function fixture(t) {
  const dom = new JSDOM('<body><div data-composer-card></div></body>')
  const { document } = dom.window
  for (const property of ['offsetWidth', 'offsetHeight']) {
    Object.defineProperty(dom.window.HTMLElement.prototype, property, {
      get() { assert.fail(`Composer glass must not read ${property} to mount`) },
    })
  }
  const surface = createComposerGlassSurface({ document, window: dom.window })
  t.after(() => { surface.dispose(); dom.window.close() })
  return { document, card: document.querySelector('[data-composer-card]'), surface }
}

test('glass mounts once and keeps the same plate through menu churn and repeated starts', async t => {
  const { document, card, surface } = fixture(t)
  surface.start()
  const plate = card.querySelector(surfaceSelector)
  assert.ok(plate)
  assert.equal(plate.getAttribute('aria-hidden'), 'true')
  assert.ok(plate.querySelector('.glass-surface--fallback > .glass-surface__sheen'))
  surface.start()
  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  document.body.append(menu)
  await Promise.resolve()
  menu.remove()
  await Promise.resolve()
  assert.deepEqual([...card.querySelectorAll(surfaceSelector)], [plate])
})

test('a hidden composer is ready when shown without measuring or remounting its plate', async t => {
  const { card, surface } = fixture(t)
  card.hidden = true
  surface.start()
  const plate = card.querySelector(surfaceSelector)
  assert.ok(plate)
  card.hidden = false
  await Promise.resolve()
  assert.deepEqual([...card.querySelectorAll(surfaceSelector)], [plate])
  assert.equal(card.hasAttribute(activeAttribute), true)
})

test('disabling glass removes only the owned plate and markers', t => {
  const { card, document, surface } = fixture(t)
  const input = card.appendChild(document.createElement('textarea'))
  surface.start()
  surface.dispose()
  assert.deepEqual([...card.children], [input])
  assert.equal(card.hasAttribute(activeAttribute), false)
  assert.equal(document.documentElement.hasAttribute('data-prts-composer-enhanced'), false)
})

test('a replacement composer receives its glass in the mutation microtask', async t => {
  const { card, document, surface } = fixture(t)
  surface.start()
  const wrapper = document.createElement('section')
  wrapper.innerHTML = '<div data-composer-card><textarea>keep this draft</textarea></div>'
  const replacement = wrapper.firstElementChild
  const input = replacement.firstElementChild
  card.replaceWith(wrapper)
  input.focus()
  input.setSelectionRange(2, 7)
  await Promise.resolve()
  assert.deepEqual([...card.children], [])
  assert.equal(card.hasAttribute(activeAttribute), false)
  assert.equal(replacement.querySelectorAll(surfaceSelector).length, 1)
  assert.equal(replacement.hasAttribute(activeAttribute), true)
  assert.equal(document.activeElement, input)
  assert.equal(input.value, 'keep this draft')
  assert.equal(input.selectionStart, 2)
  assert.equal(input.selectionEnd, 7)
})

test('composer marker changes mount and remove the glass on a connected element', async t => {
  const { document, surface } = fixture(t)
  surface.start()
  const form = document.body.appendChild(document.createElement('form'))
  await Promise.resolve()
  assert.equal(form.querySelector(surfaceSelector), null)
  form.setAttribute('data-composer-card', '')
  await Promise.resolve()
  assert.equal(form.querySelectorAll(surfaceSelector).length, 1)
  form.removeAttribute('data-composer-card')
  await Promise.resolve()
  assert.equal(form.querySelector(surfaceSelector), null)
  assert.equal(form.hasAttribute(activeAttribute), false)
})

test('glass follows cards across shared, moved and repurposed seats', async t => {
  const { document, card, surface } = fixture(t)
  const first = document.body.appendChild(document.createElement('div'))
  first.setAttribute('data-composer-seat', '')
  const second = document.body.appendChild(first.cloneNode())
  const other = card.cloneNode()
  first.append(card, other)
  surface.start()
  const marked = seat => seat.hasAttribute('data-prts-glass-seat')
  assert.ok(marked(first))
  assert.ok(!marked(second))
  second.append(card)
  await Promise.resolve()
  assert.ok(marked(first) && marked(second))
  other.remove()
  second.removeAttribute('data-composer-seat')
  await Promise.resolve()
  assert.ok(!marked(first) && !marked(second))
  second.setAttribute('data-composer-seat', '')
  await Promise.resolve()
  assert.ok(marked(second))
  surface.dispose()
  assert.ok(!marked(second))
})
