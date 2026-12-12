import { build as buildVendor } from 'esbuild'
import sharp from 'sharp'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { SESSION_PIN_STYLES } from '../src/client/preferences.js'
import { readElectricityPoses } from '../src/assets/session-electricity-motion.js'
import { createRippleRefractionMap } from './ripple-refraction.mjs'
import { compileThemeCss } from './compile-css.mjs'
import { applyMenuLettering } from './menu-lettering.mjs'
import { createExactEmblemMask, createRhodesHeroMask } from './png-alpha.mjs'
import { PARTICLE_DENSITY_PROFILES, findOrthogonalLayout } from '../src/client/particle-field-adapter.js'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const lib = resolve(root, 'lib')
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const packageName = packageJson.name
const version = packageJson.version
const factionEmblemDefinitions = [
  { key: 'rhodes-island', label: '罗德岛', file: 'rhodes-island.png', opticalScale: 0.86 },
  { key: 'lungmen', label: '龙门', file: 'lungmen.png', opticalScale: 0.84 },
  { key: 'penguin-logistics', label: '企鹅物流', file: 'penguin-logistics.png', opticalScale: 0.87 },
  { key: 'rhine-lab', label: '莱茵生命', file: 'rhine-lab.png', opticalScale: 0.87 },
  { key: 'reunion', label: '整合运动', file: 'reunion.png', opticalScale: 0.85 },
]

function encodeBinaryAlphaMask(alpha, threshold = 40) {
  if (!alpha?.length) return ''
  const bytes = [alpha[0] > threshold ? 1 : 0]
  let state = alpha[0] > threshold
  let runLength = 1
  const pushRun = length => {
    let value = length
    while (value >= 0x80) {
      bytes.push((value & 0x7f) | 0x80)
      value >>>= 7
    }
    bytes.push(value)
  }
  for (let index = 1; index < alpha.length; index += 1) {
    const next = alpha[index] > threshold
    if (next === state) {
      runLength += 1
      continue
    }
    pushRun(runLength)
    state = next
    runLength = 1
  }
  pushRun(runLength)
  return Buffer.from(bytes).toString('base64')
}

const [rawCssText, stabilizationCss, refinementCss, themeSettingsWorkbenchCss, facilityVectorCss, startupSequenceCss, rightSidebarCss, backgroundCss, rawMenuCardCss, questionRecordCss, emblem, prtsEmblemBytes, factionEmblemBytes] = await Promise.all([
  readFile(resolve(root, 'src/styles/prts.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/stabilization.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/refinement.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/theme-settings-workbench.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/facility-vector.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/startup-sequence.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/right-sidebar.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/custom-background.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/menu-card.css'), 'utf8'),
  readFile(resolve(root, 'src/styles/question-record.css'), 'utf8'),
  readFile(resolve(root, 'src/assets/rhodes-dsh.svg'), 'utf8'),
  readFile(resolve(root, 'src/assets/prts-original-avatar.png')),
  Promise.all(factionEmblemDefinitions.map(({ file }) =>
    readFile(resolve(root, 'src/assets/faction-emblems', file)),
  )),
])
const sessionPinRules = await Promise.all(Object.keys(SESSION_PIN_STYLES).filter(style => style !== 'native').map(async style => {
  const svg = await readFile(resolve(root, 'src/assets/session-pins', style + '.svg'), 'utf8')
  const url = 'data:image/svg+xml,' + encodeURIComponent(svg.trim().replace(/\s+/g, ' '))
  return `html[data-dsh-prts][data-prts-session-pin-style="${style}"] { --prts-session-pin-art: url("${url}"); }`
}))
const menuCardCss = applyMenuLettering(rawMenuCardCss)
const missionDispatchCss = await readFile(resolve(root, 'src/styles/mission-dispatch.css'), 'utf8')
const engineeringRecordCss = await readFile(resolve(root, 'src/styles/engineering-record.css'), 'utf8')
const taskRegisterCss = (await readFile(resolve(root, 'src/styles/task-register.css'), 'utf8'))
  .replaceAll('__PRTS_TASK_STAMP__', `data:image/png;base64,${(await readFile(resolve(root, 'src/assets/task-stamp.png'))).toString('base64')}`)

function compactCss(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s*([{}])\s*/g, '$1')
    .replace(/;}/g, '}')
    .replace(/\s*,\s*/g, ',')
}

const cursorAnimation = JSON.parse(await readFile(resolve(root, 'src/assets/cursors/animation.json'), 'utf8'))
const cursorImage = async file => `data:image/png;base64,${(await readFile(resolve(root, 'src/assets/cursors', file))).toString('base64')}`
const cursorAssets = {
  refractionMap: `data:image/png;base64,${(await createRippleRefractionMap()).toString('base64')}`,
  feedbackCss: compactCss(await readFile(resolve(root, 'src/styles/cursor-feedback.css'), 'utf8')),
  hotspot: cursorAnimation.hotspot,
  link: {
    hotspot: cursorAnimation.link.hotspot,
    hold: await cursorImage('prts-link-hold.png'),
    press: await Promise.all(cursorAnimation.link.press.map(async frame => ({ url: await cursorImage(frame.file), duration: frame.duration }))),
    release: await Promise.all(cursorAnimation.link.release.map(async frame => ({ url: await cursorImage(frame.file), duration: frame.duration }))),
  },
  resize: Object.fromEntries(await Promise.all(['ns', 'ew', 'nesw', 'nwse'].map(async direction => [direction, await cursorImage(`prts-resize-${direction}.png`)]))),
  hold: await cursorImage('prts-hand-hold.png'),
  press: await Promise.all(cursorAnimation.press.map(async frame => ({ url: await cursorImage(frame.file), duration: frame.duration }))),
  release: await Promise.all(cursorAnimation.release.map(async frame => ({ url: await cursorImage(frame.file), duration: frame.duration }))),
}
const cursorCss = (await readFile(resolve(root, 'src/styles/cursor.css'), 'utf8'))
  .replaceAll('__PRTS_RESIZE_EW__', await cursorImage('prts-resize-ew.png'))
  .replaceAll('__PRTS_HAND__', `data:image/png;base64,${(await readFile(resolve(root, 'src/assets/cursors/prts-hand.png'))).toString('base64')}`)
  .replaceAll('__PRTS_TEXT__', await cursorImage('prts-text.png'))
  .replaceAll('__PRTS_LINK__', await cursorImage('prts-link.png'))
  .replaceAll('__PRTS_GRAB__', await cursorImage('prts-grab.png'))
  .replaceAll('__PRTS_GRABBING__', await cursorImage('prts-grabbing.png'))
  .replaceAll('__PRTS_NOT_ALLOWED__', await cursorImage('prts-not-allowed.png'))
const glassSurfaceCss = await readFile(resolve(root, 'src/vendor/react-bits/GlassSurface.css'), 'utf8')
const cssBeforeWorkbench = await compileThemeCss(`${rawCssText}\n${stabilizationCss}\n${refinementCss}`)
const workbenchCss = await compileThemeCss(themeSettingsWorkbenchCss)
const sessionPreviewCss = await compileThemeCss(await readFile(resolve(root, 'src/styles/session-preview.css'), 'utf8'))
const cssAfterWorkbench = await compileThemeCss(`${facilityVectorCss}\n${sessionPinRules.join('\n')}\n${startupSequenceCss}\n${rightSidebarCss}\n${backgroundCss}\n${menuCardCss}\n${questionRecordCss}\n${missionDispatchCss}\n${engineeringRecordCss}\n${taskRegisterCss}\n${cursorCss}\n[data-prts-composer-glass-surface] { ${glassSurfaceCss} }`)
const cssText = [cssBeforeWorkbench, workbenchCss, cssAfterWorkbench].join(' ')
const workbenchCssStart = cssBeforeWorkbench.length + 1
const workbenchCssRange = [workbenchCssStart, workbenchCssStart + workbenchCss.length]
const prtsEmblem = `data:image/png;base64,${prtsEmblemBytes.toString('base64')}`
const settingsEmblem = 'data:image/png;base64,' + (await sharp(factionEmblemBytes[0]).png().toBuffer()).toString('base64')
const factionEmblems = factionEmblemDefinitions.map(definition => ({
  key: definition.key,
  label: definition.label,
}))
function buildMaskRecord(key, input, opticalScale, createMask = createExactEmblemMask) {
  const mask = createMask(input, { opticalScale })
  const latticeHints = Object.fromEntries(Object.keys(PARTICLE_DENSITY_PROFILES).map(density => {
    const layout = findOrthogonalLayout(mask, density)
    return [density, {
      pitch: layout.pitch,
      offsetX: layout.offsetX,
      offsetY: layout.offsetY,
    }]
  }))
  return {
    key,
    width: mask.width,
    height: mask.height,
    alpha: encodeBinaryAlphaMask(mask.alpha),
    encoding: 'binary-rle-v1',
    opticalScale: mask.opticalScale,
    latticeHints,
  }
}

const factionEmblemMasks = factionEmblemDefinitions.map((definition, index) => {
  return buildMaskRecord(definition.key, factionEmblemBytes[index], definition.opticalScale)
})
const heroEmblemMask = buildMaskRecord('rhodes-island-hero', factionEmblemBytes[0], 0.94, createRhodesHeroMask)


const clientModulePaths = [
  'src/shared/background-region.js',
  'src/client/background-region-editor.js',
  'src/client/background-layout.js',
  'src/client/spine-colors.js',
  'src/client/card-heights.js',
  'src/client/preferences.js',
  'src/client/native-preferences.js',
  'src/client/file-drop.js',
  'src/client/color-editor.js',
  'src/client/page-controls.js',
  'src/client/theme-transfer.js',
  'src/client/theme-transfer-panel.js',
  'src/client/emblem-reorder.js',
  'src/client/custom-emblem.js',
  'src/client/avatar-crop.js',
  'src/client/custom-avatar.js',
  'src/client/opacity-dial.js',
  'src/client/custom-background.js',
  'src/client/emblem-tool-preview.js',
  'src/client/host-geometry-adapter.js',
  'src/client/composer-glass-adapter.js',
  'src/client/native-settings-shell.js',
  'src/client/floating-glass-adapter.js',
  'src/client/assistant-glass-adapter.js',
  'src/client/particle-field-adapter.js',
  'src/client/to-bottom-adapter.js',
  'src/client/conversation-control-adapter.js',
  'src/client/embedded-conversation-adapter.js',
  'src/client/mission-dispatch-adapter.js',
  'src/client/layout-stability-diagnostics.js',
  'src/client/facility-geometry.js',
  'src/client/session-path-effect.js',
  'src/client/session-resonance.js',
  'src/client/session-electricity.js',
  'src/client/session-lifeline.js',
  'src/client/facility-vector.js',
  'src/client/preview-markdown.js',
  'src/client/session-summary-preview.js',
  'src/client/session-status-markers.js',
  'src/client/session-card-reveal.js',
  'src/client/sidebar-control-adapter.js',
  'src/client/rc7-adapter.js',
  'src/client/theme-controller-v2.js',
  'src/client/status-projection.js',
  'src/client/ui-store.js',
  'src/client/startup-sequence.js',
  'src/client/settings-page.js',
  'src/client/theme-settings-workbench.js',
  'src/client/operations-shell-v2.js',
  'src/client/composer-glass-surface.js',
  'src/client/index.js',
]
const moduleSources = await Promise.all(clientModulePaths.map(path =>
  readFile(resolve(root, path), 'utf8'),
))

function bundleModule(source) {
  return source
    .replace(/^\s*\/\/.*\n/gm, "")
    .replace(/^import\s+.*$/gm, '')
    .replace(/^export\s+(async\s+)?(const|function)\s+/gm, '$1$2 ')
    .replace(/^[ \t]+/gm, '')
    .replace(/^[ \t]*\r?\n/gm, '')
}

const markdownSource = await readFile(resolve(root, 'node_modules/markdown-it/dist/markdown-it.min.js'), 'utf8')
const markdownLicense = (await Promise.all([
  'markdown-it/LICENSE', 'entities/LICENSE', 'linkify-it/LICENSE',
  'mdurl/LICENSE', 'punycode.js/LICENSE-MIT.txt', 'uc.micro/LICENSE.txt',
].map(async path => path + '\n' + await readFile(resolve(root, 'node_modules', path), 'utf8')))).join('\n\n')
const markdownBundle = `/*
${markdownLicense}
*/
const MarkdownIt = (() => {
  const module = {exports:{}};
  const exports = module.exports;
  ${markdownSource.replace(/\/\/# sourceMappingURL=.*$/m, '')}
  return module.exports;
})();`

const cursorVendor = await buildVendor({
  entryPoints: [resolve(root, 'src/client/cursor-adapter.js')],
  bundle: true, write: false, format: 'iife', globalName: 'PrtsNativeCursor', minify: true,
  legalComments: 'inline',
})
const cursorBundle = cursorVendor.outputFiles[0].text + '\nconst createCursorAdapter = PrtsNativeCursor.createCursorAdapter;'

const glassLicense = await readFile(resolve(root, 'src/vendor/react-bits/LICENSE.md'), 'utf8')
// Store each sampled coordinate in one byte, retaining signed heights in the source table.
const electricityPoseRows = readElectricityPoses().map(row => {
  if (!row.every(value => Number.isInteger(value) && value >= -4 && value <= 251)) {
    throw new RangeError('Electricity pose coordinate does not fit in one byte')
  }
  return Buffer.from(row.map(value => value + 4)).toString('base64')
})
const bundledSource = moduleSources.map(bundleModule).join('\n')

const host = `export { PACKAGE_ID, THEME_PLUGIN_ID, Config, inject, apply } from '../src/index.js'\n`
const client = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(packageName)},
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    const PRTS_VERSION = ${JSON.stringify(version)};
    const PRTS_CSS = ${JSON.stringify(cssText)};
    const PRTS_WORKBENCH_CSS_RANGE = ${JSON.stringify(workbenchCssRange)};
    const PRTS_SESSION_PREVIEW_CSS = ${JSON.stringify(sessionPreviewCss)};
    const PRTS_ASSETS = Object.freeze({
      cursor: ${JSON.stringify(cursorAssets)},
      emblem: ${JSON.stringify(emblem)},
      settingsEmblem: ${JSON.stringify(settingsEmblem)},
      prtsEmblem: ${JSON.stringify(prtsEmblem)},
      emblems: ${JSON.stringify(factionEmblems)},
      emblemMasks: ${JSON.stringify(factionEmblemMasks)},
      heroEmblemMask: ${JSON.stringify(heroEmblemMask)}
    });
    ${cursorBundle}
    /* React Bits GlassSurface CSS
${glassLicense}
*/
    ${markdownBundle}
    function readElectricityPoses() {
      return ${JSON.stringify(electricityPoseRows.join('.'))}.split('.').map(row => Array.from(atob(row), ch => ch.charCodeAt(0) - 4));
    }
    ${bundledSource}
    exports.cssText = PRTS_CSS + ' ' + PRTS_SESSION_PREVIEW_CSS;
    exports.assets = PRTS_ASSETS;
    exports.inject = inject;
    exports.apply = apply;
    exports.applyPrtsPlugin = applyPrtsPlugin;
    return module.exports;
  }
});
`

async function atomicWrite(path, content) {
  const temp = `${path}.tmp`
  await writeFile(temp, content)
  await rename(temp, path)
}

await mkdir(lib, { recursive: true })
await atomicWrite(resolve(lib, 'index.js'), host)
await atomicWrite(resolve(lib, 'client.js'), client)
