import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const output = resolve(process.argv[2] || 'artifacts/motion-lab.html')
const read = name => readFile(resolve(here, name), 'utf8')
const style = await read('../../src/styles/facility-vector.css')
const start = style.indexOf('html[data-dsh-prts] [data-prts-session-lifeline] {')
const end = style.indexOf('html[data-dsh-prts][data-prts-motion="reduced"] [data-prts-session-lifeline]', start)
if (start < 0 || end < 0) throw Error('Cannot locate the sidebar effect styles')
const sheet = await readFile(resolve(here, '../../lib/session-sand.png'))
const effects = style.slice(start, end).replace('/prts-theme-api/backgrounds/session-sand.png?v=__PRTS_SAND_REV__',
  'data:image/png;base64,' + sheet.toString('base64'))
if (!effects.includes('data:image/png')) throw Error('Cannot inline the particle sheet')
const results = process.argv[3] ? JSON.parse(await readFile(process.argv[3], 'utf8')) : null
const { version } = JSON.parse(await read('../../package.json'))
if (results) {
  for (const kind of ['resonance', 'flow', 'electric']) {
    for (const mode of 'ABCD') {
      const samples = results.samples.filter(sample => sample.kind === kind && sample.mode === mode)
      if (samples.length !== 5 || samples.some(s => ![s.cpu, s.gpu, s.watts].every(Number.isFinite))) {
        throw Error('Expected five complete samples for ' + kind + ' / ' + mode)
      }
    }
  }
}
const { outputFiles } = await build({
  entryPoints: [resolve(here, 'page.js')], bundle: true, write: false, format: 'iife',
  target: 'chrome110', define: { MEASUREMENTS: JSON.stringify(results) },
})
const css = await read('page.css')
const html = (await read('page.html')).replace('{{VERSION}}', version)
  .replace('/* STYLE */', () => effects + css)
  .replace('/* SCRIPT */', () => outputFiles[0].text.replaceAll('</script', '<\\/script'))
await mkdir(dirname(output), { recursive: true })
await writeFile(output, html)
console.log(output)
