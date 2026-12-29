import { build } from 'esbuild'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { signalEyeCss } from './signal-eye.mjs'
import { buildRunningOrbit } from './session-running-orbit.mjs'
import { buildSandSheet } from './session-sand-sheet.mjs'
import { createRippleRefractionMap } from './ripple-refraction.mjs'
import { compileThemeCss } from './compile-css.mjs'
import { applyMenuLettering } from './menu-lettering.mjs'
import { createExactEmblemMask, createRhodesHeroMask } from './png-alpha.mjs'
import { PARTICLE_DENSITY_PROFILES, findOrthogonalLayout } from '../src/client/particle-field-adapter.js'
import { SESSION_PIN_STYLES } from '../src/client/preferences.js'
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

const [rawCssText, stabilizationCss, rawRefinementCss, themeSettingsWorkbenchCss, facilityVectorCss, startupSequenceCss, rightSidebarCss, backgroundCss, rawMenuCardCss, questionRecordCss, emblem, prtsEmblemBytes, factionEmblemBytes] = await Promise.all([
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

const svgData = async path => `data:image/svg+xml;base64,${(await readFile(resolve(root, path))).toString('base64')}`

// Cache the shared eye white at twice its drawing resolution. Apply the
// original CSS brightness(.77) saturate(.73) in sRGB, preserving mask alpha.
async function scleraTexture() {
  const { data, info } = await sharp(resolve(root, 'src/assets/signals/sclera.svg'))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    const gray = .213 * data[i] + .715 * data[i + 1] + .072 * data[i + 2]
    for (let c = i; c < i + 3; c++) data[c] = Math.round(.77 * (.73 * data[c] + .27 * gray))
  }
  const art = await sharp(data, { raw: info }).webp({ quality: 87, effort: 6, smartSubsample: true }).toBuffer()
  return `data:image/webp;base64,${art.toString('base64')}`
}

async function pinShadow(svg, color, cell) {
  // Only the cast shadow follows the palette. Keep the contact crease dark.
  const image = sharp(Buffer.from(svg.replaceAll('currentColor', color)), { density: 144 })
    .resize({ height: 144 })
  if (cell != null) image.extract({ left: cell * 160, top: 0, width: 160, height: 144 })
  const art = await image.webp({ lossless: true }).toBuffer()
  return `data:image/webp;base64,${art.toString('base64')}`
}

const pinLayerSize = '--prts-pin-layer: 0 calc(70% + var(--prts-pin-offset-y, 0px)) / var(--prts-pin-width, 100%) auto;'
const pinLayers = {
  // Each blade in the two-cell sprite pivots at its own cut, (52, 128) and (20, 120).
  lappland: `
    ${pinLayerSize}
    --prts-pin-contact: var(--prts-pin-pair);
    --prts-pin-pivot: 12.5% 83.333%;
    --prts-pin-face: right / 200% 100%;
    &::before {
      content: "";
      transform-origin: 32.5% 88.889%;
      background: var(--prts-pin-art) left / 200% 100% no-repeat;
    }`,
  // Clip the tip at (16, 98) and keep the handle clear of the menu on tall cards.
  lapluma: `
    ${pinLayerSize}
    --prts-pin-max: 38px;
    --prts-pin-contact: var(--prts-pin-hook);
    --prts-pin-pivot: 10% 68.056%;
    --prts-pin-clip: polygon(0 64.72%, 25% 73.056%, 25% 100%, 100% 100%, 100% 0, 0 0);`,
}

const illustratedPins = Object.keys(SESSION_PIN_STYLES).filter(name => name !== 'native')
const pinRules = await Promise.all(illustratedPins.map(async name => {
  const image = await svgData(`src/assets/session-pins/${name}.svg`)
  return `&[data-prts-session-pin-style="${name}"] [data-prts-session-pin]:has(> svg),
    & [data-prts-pin-sample="${name}"] {
      --prts-pin-art: url("${image}");
      ${pinLayers[name] ?? ''}
    }`
}))
const contact = await readFile(resolve(root, 'src/assets/session-pins/contact.svg'), 'utf8')
const pair = await readFile(resolve(root, 'src/assets/session-pins/contact-pair.svg'), 'utf8')
const hook = await readFile(resolve(root, 'src/assets/session-pins/contact-hook.svg'), 'utf8')
const pinShadows = async color => `
  --prts-pin-contact: url("${await pinShadow(contact, color)}");
  --prts-pin-hook: url("${await pinShadow(hook, color)}");
  --prts-pin-pair: url("${await pinShadow(pair, color, 0)}"), url("${await pinShadow(pair, color, 1)}");`
const refinementCss = rawRefinementCss
  .replace('/* __PRTS_PIN_RULES__ */', pinRules.join('\n'))
  .replace('/* __PRTS_CONTACT_DARK__ */', await pinShadows('#5e686f'))
  .replace('/* __PRTS_CONTACT_LIGHT__ */', await pinShadows('#020409'))

const menuCardCss = applyMenuLettering(rawMenuCardCss)
const accessConfirmationCss = await readFile(resolve(root, 'src/styles/access-confirmation.css'), 'utf8')
const missionDispatchCss = await readFile(resolve(root, 'src/styles/mission-dispatch.css'), 'utf8')
const engineeringRecordCss = await readFile(resolve(root, 'src/styles/engineering-record.css'), 'utf8')
const taskRegisterCss = (await readFile(resolve(root, 'src/styles/task-register.css'), 'utf8'))
  .replaceAll('__PRTS_TASK_STAMP__', `data:image/png;base64,${(await readFile(resolve(root, 'src/assets/task-stamp.png'))).toString('base64')}`)

const timelineCss = (await readFile(resolve(root, 'src/styles/timeline.css'), 'utf8'))
  .replace('__PRTS_TIMELINE_FORK__', await svgData('src/vendor/phosphor/git-fork.svg'))
  .replace('__PRTS_TIMELINE_MAP__', await svgData('src/assets/topographic-map.svg'))

const signalHostCss = await readFile(resolve(root, 'src/styles/signal-host.css'), 'utf8')
const signalCss = await compileThemeCss((await readFile(resolve(root, 'src/styles/conversation-signal.css'), 'utf8'))
  .replace('/* __PRTS_EYE_POSES__ */', signalEyeCss()))

const goalCss = (await readFile(resolve(root, 'src/styles/goal.css'), 'utf8'))
  .replace('__PRTS_GOAL_CARD__', await svgData('src/assets/goal-card.svg'))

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
const workspacePresetsCss = await readFile(resolve(root, 'src/styles/workspace-presets.css'), 'utf8')
const workbenchCss = await compileThemeCss(`${themeSettingsWorkbenchCss}\n${workspacePresetsCss}`)
const sessionPreviewCss = await compileThemeCss(await readFile(resolve(root, 'src/styles/session-preview.css'), 'utf8'))
const [sandSheet, runningOrbit] = await Promise.all([buildSandSheet(), buildRunningOrbit()])
const organizerCss = await readFile(resolve(root, 'src/styles/workspace-organizer.css'), 'utf8')
const facilityCss = facilityVectorCss
  .replace('__PRTS_SAND_REV__', createHash('sha256').update(sandSheet).digest('hex').slice(0, 12))
  .replace('__PRTS_RUNNING_ORBIT__', `data:image/webp;base64,${runningOrbit.toString('base64')}`)
const cssAfterWorkbench = await compileThemeCss(`${organizerCss}\n${facilityCss}\n${startupSequenceCss}\n${rightSidebarCss}\n${backgroundCss}\n${menuCardCss}\n${accessConfirmationCss}\n${questionRecordCss}\n${missionDispatchCss}\n${engineeringRecordCss}\n${taskRegisterCss}\n${timelineCss}\n${goalCss}\n${signalHostCss}\n${cursorCss}\n[data-prts-composer-glass-surface] { ${glassSurfaceCss} }`)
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


const markdownLicense = (await Promise.all([
  'markdown-it/LICENSE', 'entities/LICENSE', 'linkify-it/LICENSE',
  'mdurl/LICENSE', 'punycode.js/LICENSE-MIT.txt', 'uc.micro/LICENSE.txt',
].map(async path => path + '\n' + await readFile(resolve(root, 'node_modules', path), 'utf8')))).join('\n\n')
const phosphorLicense = await readFile(resolve(root, 'src/vendor/phosphor/LICENSE'), 'utf8')
const glassLicense = await readFile(resolve(root, 'src/vendor/react-bits/LICENSE.md'), 'utf8')
const bundle = await build({
  entryPoints: [resolve(root, 'src/client/index.js')],
  bundle: true,
  write: false,
  platform: 'browser',
  define: {
    __PRTS_AMIYA_IRIS__: JSON.stringify('data:image/webp;base64,' +
      (await readFile(resolve(root, 'src/assets/signals/amiya-iris.webp'))).toString('base64')),
    __PRTS_SCLERA_TEXTURE__: JSON.stringify(await scleraTexture()),
    __PRTS_IRIS_TEXTURE__: JSON.stringify('data:image/webp;base64,' +
      (await readFile(resolve(root, 'src/assets/signals/iris.webp'))).toString('base64')),
  },
  target: 'es2022',
  format: 'iife',
  globalName: 'PrtsClient',
  minify: true,
  charset: 'utf8',
  legalComments: 'inline',
})
// Encode recurring declarations, selectors and identifiers once. Expand synchronously in
// the factory so the first paint and workbench offsets use the original CSS.
function unpackStyles(packed, words) {
  return packed.replace(/[\u0100-\u04ff\ue400-\uf8ff]/g, c => words[c.charCodeAt(0) - (c < '\ue400' ? 0x100 : 0xe000)])
}
function packStyles(css) {
  // Keep repeated function prefixes and coordinate sequences together. This
  // also reduces the number of replacements needed at first paint.
  const tokens = /(?:[-\w]+:)?color-mix\(in srgb,|[-\w]+:(?:1px solid |[-\w]+\()|-?[\d.]+%?(?:[ ,]-?[\d.]+%?)+(?=[, )])|var\(|!important|[-\w]+:[-\w.]+(?=[;}!])|html\[data-dsh-prts\] ?|\[[^\]]+\]|[-a-zA-Z0-9.#_%]+|:[a-z-]+\(/g
  const counts = new Map()
  for (const [token] of css.matchAll(tokens)) {
    if (token.length > 3) counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  // Use two-byte codes for the most frequent words, then private-use codes.
  // Only reserve words that cover the dictionary cost even in the longer range.
  const words = [...counts].filter(([word, n]) => (word.length - 3) * (n - 1) > 6)
    .sort((a, b) => b[1] - a[1]).map(([word]) => word).slice(0, 0x1900)
  const codes = new Map(words.map((word, i) => [word, String.fromCharCode(i < 0x400 ? 0x100 + i : 0xe000 + i)]))
  const packed = css.replace(tokens, token => codes.get(token) ?? token)
  if (unpackStyles(packed, words) !== css) {
    throw new Error('CSS dictionary did not round-trip')
  }
  return { packed, words }
}
const { packed, words } = packStyles(cssText + signalCss)
const environment = {
  version, workbenchCssRange, sessionPreviewCss,
  assets: {
    cursor: cursorAssets, emblem, settingsEmblem, prtsEmblem,
    emblems: factionEmblems, emblemMasks: factionEmblemMasks, heroEmblemMask,
  },
}

const host = `export { PACKAGE_ID, THEME_PLUGIN_ID, Config, inject, apply } from '../src/index.js'\n`
// Initialize the graph inside the factory so each host gets independent module state.
const client = `/* React Bits GlassSurface CSS
${glassLicense}
*/
/* Phosphor Icons — Git Fork
${phosphorLicense}
*/
/*
${markdownLicense}
*/
window.__ModuleLoader__.load({
  id: ${JSON.stringify(packageName)},
  factory: (require) => {
    ${bundle.outputFiles[0].text}
    const words = ${JSON.stringify(words)};
    const styles = (${unpackStyles})(${JSON.stringify(packed)}, words);
    return PrtsClient.createPrtsModule(require, { cssText: styles.slice(0, ${cssText.length}), signalCss: styles.slice(${cssText.length}), ...${JSON.stringify(environment)} });
  }
});
`

async function atomicWrite(path, content) {
  const temp = `${path}.tmp`
  await writeFile(temp, content)
  await rename(temp, path)
}

await mkdir(lib, { recursive: true })
await atomicWrite(resolve(lib, 'session-sand.png'), sandSheet)
await atomicWrite(resolve(lib, 'index.js'), host)
await atomicWrite(resolve(lib, 'client.js'), client)
