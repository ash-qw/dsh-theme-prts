import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createDom } from './dom.mjs'
import { supportedDshVersions } from './dsh-versions.mjs'

const [fixture, source] = await Promise.all([
  readFile(new URL('../fixtures/rc7-harness.html', import.meta.url), 'utf8'),
  readFile(new URL('../../lib/client.js', import.meta.url), 'utf8'),
])

// Use the same entry point as DSH. No imports or plugin globals are supplied to the bundle.
export function loadBrowserModule(t, version = supportedDshVersions.at(-1)) {
  const dom = createDom(fixture, {
    url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only',
  })
  const { window } = dom
  const cleanups = [], imports = [], slots = new Map(), modules = []
  const dispose = () => cleanups.splice(0).reverse().forEach(fn => fn())
  t.after(() => { dispose(); window.close() })
  window.__DSH_BOOT__ = { release: { version } }
  window.__ModuleLoader__ = { load: entry => modules.push(entry) }
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  window.localStorage.setItem('dsh.ui.prts.host-cache.v1', JSON.stringify({ enabled: true, bootAnimation: false }))
  window.eval(source)
  assert.equal(modules.length, 1)
  const [{ id, factory }] = modules
  const loadHostModule = name => {
    imports.push(name)
    if (name === 'react') return { createElement: (tag, props, ...children) => ({ tag, props, children }) }
    if (name === '@deepseek-ai/dsh-client-store') return { defineStore: spec => spec }
    assert.fail('Unexpected host import ' + name)
  }
  const client = factory(loadHostModule)
  const ctx = {
    theme: { getTheme: () => 'dark' },
    slots: {
      inject: (_, register) => register(),
      register(options, component) {
        slots.set(options.id, { options, component })
        return () => slots.delete(options.id)
      },
    },
    effect(fn) { cleanups.push(fn()) },
  }
  return { id, factory, client, imports, source, ctx, slots, window, document: window.document, dispose }
}
