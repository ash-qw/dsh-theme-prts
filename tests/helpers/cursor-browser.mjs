import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const clientPath = fileURLToPath(new URL('../../lib/client.js', import.meta.url))
let cursorModule

// These isolated pages exercise the cursor without mounting the rest of the host.
export async function loadCursorStyles(page) {
  await page.evaluate(() => {
    window.__ModuleLoader__ = { load: entry => { window.prtsTest = entry.factory(() => ({})) } }
  })
  await page.addScriptTag({ path: clientPath })
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = window.prtsTest.cssText
    document.head.append(style)
  })
}

export async function startCursor(page, preferences = {}) {
  cursorModule ??= build({
    entryPoints: [fileURLToPath(new URL('../../src/client/cursor-adapter.js', import.meta.url))],
    bundle: true, format: 'esm', platform: 'browser', write: false,
  }).then(result => result.outputFiles[0].text)
  await page.evaluate(async ({ source, preferences }) => {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    try {
      const { createCursorAdapter } = await import(url)
      window.cursorAdapter = createCursorAdapter({ document, window, assets: window.prtsTest.assets.cursor })
      window.cursorAdapter.update({ enabled: true, cursor: 'prts', ...preferences })
    } finally {
      URL.revokeObjectURL(url)
    }
  }, { source: await cursorModule, preferences })
}
