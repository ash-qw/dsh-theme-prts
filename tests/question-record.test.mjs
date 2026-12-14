import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import postcss from 'postcss'
import { compileThemeCss } from '../scripts/compile-css.mjs'
import { loadBrowserModule } from './helpers/browser-module.mjs'

const source = await readFile(new URL('../src/styles/question-record.css', import.meta.url), 'utf8')
const styles = postcss.parse(await compileThemeCss(source))

test('question archives are bundled after shared materials', t => {
  assert.ok(Buffer.byteLength(source) < 8 * 1024, 'question archive source styles stay within 8 KiB')
  const { client: { cssText } } = loadBrowserModule(t)
  const menu = cssText.indexOf('--prts-menu-card-soft:')
  const questions = cssText.indexOf('--prts-reply-surface:')
  assert.ok(menu >= 0 && questions > menu)
  assert.ok(cssText.includes('[data-question-reply][data-reply-outcome]'))
})

test('compiled archive rules are scoped to the active theme and independent of conversation roles', () => {
  styles.walkRules(rule => {
    for (const selector of rule.selectors) {
      assert.ok(selector.includes('[data-dsh-prts]'), selector)
      assert.doesNotMatch(selector, /conversation-style|message-role|chat-flow-kind|avatar/)
      if (!selector.includes('[data-question-reply][data-reply-outcome]')) {
        rule.walkDecls(decl => assert.ok(decl.prop.startsWith('--prts-reply-'), decl.toString()))
      }
    }
  })
})

test('each generated decoration is click-through and silent for assistive technology', () => {
  const decorations = []
  styles.walkDecls('content', decl => {
    const rule = decl.parent
    decorations.push(rule.selector)
    assert.match(rule.selector, /::(?:before|after)$/)
    if (decl.value !== '""') assert.match(decl.value, /\/\s*""$/)
    const events = rule.nodes.filter(node => node.prop === 'pointer-events')
    assert.equal(events.at(-1)?.value, 'none', rule.selector)
  })
  assert.equal(decorations.length, 5)
})

test('archive declarations never truncate answers or load remote assets', () => {
  styles.walkDecls(({ prop, value }) => {
    assert.doesNotMatch(prop, /line-clamp|text-overflow|^(animation|transition)(-|$)/)
    assert.doesNotMatch(value, /url\(|baker-opacity|classic-user/)
    if (prop === 'display') assert.notEqual(value, 'none')
    if (prop === 'overflow') assert.notEqual(value, 'hidden')
  })
})
