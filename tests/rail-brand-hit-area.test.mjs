import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

import { loadBrowserModule } from './helpers/browser-module.mjs'

const sourceCss = await readFile(new URL('../src/styles/prts.css', import.meta.url), 'utf8')

test('macOS windowed rail brand owns the window chrome inset', () => {
  assert.match(
    sourceCss,
    /\[data-platform=darwin\]:not\(\[data-fullscreen\]\) \[data-prts-nav-rail\]\s*\{\s*padding-top:\s*0;\s*\}/,
    'rail should not reserve the top inset with padding',
  )
  assert.match(
    sourceCss,
    /\[data-platform=darwin\]:not\(\[data-fullscreen\]\) \[data-prts-rail-brand\]\s*\{\s*box-sizing:\s*border-box;\s*height:\s*96px;[\s\S]*?padding-top:\s*32px;\s*\}/,
    'settings button should own the 32px chrome inset and stay 96px tall',
  )
})

test('the mounted rail excludes window drag and carries the tall brand rules', t => {
  const { client, ctx, document } = loadBrowserModule(t)
  client.apply(ctx)
  const rail = document.querySelector('nav[data-prts-nav-rail]')
  assert.ok(rail.hasAttribute('data-window-drag-exclude'))
  assert.ok(rail.querySelector('[data-prts-rail-brand]'))
  assert.match(client.cssText, /\[data-prts-nav-rail\]\{padding-top:\s*0\}/)
  assert.match(client.cssText, /\[data-prts-rail-brand\]\{box-sizing:\s*border-box;\s*height:\s*96px;\s*padding-top:\s*32px\}/)
})
