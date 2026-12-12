import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { promisify } from 'node:util'
import { decodePngAlpha } from '../scripts/png-alpha.mjs'

const execFileAsync = promisify(execFile)

async function readText(path) {
  try {
    return await readFile(new URL(path, import.meta.url), 'utf8')
  } catch {
    return null
  }
}

async function readBytes(path) {
  try {
    return await readFile(new URL(path, import.meta.url))
  } catch {
    return null
  }
}

test('declares only the supported dsh 0.2.2-rc.2, rc.3 and rc.5 client contracts', async () => {
  const source = await readText('../package.json')
  assert.ok(source, 'package.json should exist')
  const pkg = JSON.parse(source)
  assert.equal(pkg.name, '@ash-qw/dsh-theme-prts')
  const lock = JSON.parse(await readText('../package-lock.json'))
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
  assert.equal(pkg.private, false)
  assert.deepEqual(pkg.publishConfig, {
    access: 'public',
    provenance: true,
    registry: 'https://registry.npmjs.org',
  })
  assert.equal(pkg.repository.url, 'git+https://github.com/ash-qw/dsh-theme-prts.git')
  assert.deepEqual(pkg.engines, {
    node: '>=20.9.0',
    dsh: '0.2.2-rc.2 || 0.2.2-rc.3 || 0.2.2-rc.5',
  })
  assert.deepEqual(lock.packages[''].engines, pkg.engines)
  assert.deepEqual(pkg.dsh.client, { platform: 'web', immediately: true })
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['./client'].default, './lib/client.js')

  const workflow = await readText('../.github/workflows/publish-package.yml')
  assert.ok(workflow, 'npm publish workflow should exist')
  assert.match(workflow, /id-token:\s*write/)
  assert.match(workflow, /github\.repository == 'ash-qw\/dsh-theme-prts'/)
  assert.match(workflow, /node-version:\s*24/)
  assert.match(workflow, /registry-url:\s*https:\/\/registry\.npmjs\.org/)
  assert.match(workflow, /npm publish --access public --provenance/)
  assert.doesNotMatch(workflow, /NODE_AUTH_TOKEN|npm\.pkg\.github\.com|packages:\s*write/)

  const patch = await readText('../cordis.patch.yml')
  assert.ok(patch, 'cordis.patch.yml should exist')
  assert.match(patch, /id: theme-prts/)
  const patchPackageName = patch.match(/\bname:\s*['"]([^'"]+)['"]/)?.[1]
  assert.equal(patchPackageName, pkg.name, 'bundle patch package name must match package.json')

  const readmeZh = await readText('../README.md')
  const readmeEn = await readText('../README.en.md')
  assert.match(readmeZh, /`0\.2\.1-rc\.2`/)
  assert.match(readmeEn, /`0\.2\.1-rc\.2`/)
  assert.match(readmeZh, /`0\.2\.1-rc\.3`/)
  assert.match(readmeEn, /`0\.2\.1-rc\.3`/)
  assert.match(readmeZh, /`0\.2\.1-rc\.5`/)
  assert.match(readmeEn, /`0\.2\.1-rc\.5`/)
  assert.match(readmeZh, /`0\.2\.2-rc\.1`/)
  assert.match(readmeEn, /`0\.2\.2-rc\.1`/)
  assert.match(readmeZh, /`0\.2\.2-rc\.2`/)
  assert.match(readmeEn, /`0\.2\.2-rc\.2`/)
  assert.match(readmeZh, /`0\.2\.2-rc\.3`/)
  assert.match(readmeEn, /`0\.2\.2-rc\.3`/)
  assert.match(readmeZh, /`0\.2\.2-rc\.5`/)
  assert.match(readmeEn, /`0\.2\.2-rc\.5`/)
  assert.match(readmeZh, /compatibility-audit-2026-11-19\.md/)
  assert.match(readmeEn, /compatibility-audit-2026-11-19\.md/)
  assert.match(readmeZh, /`@ash-qw\/dsh-theme-prts@3\.2\.1`/)
  assert.match(readmeEn, /`@ash-qw\/dsh-theme-prts@3\.2\.1`/)
})

test('build writes Host and browser module-loader entries', async () => {
  await execFileAsync(process.execPath, ['scripts/build.mjs'], {
    cwd: new URL('..', import.meta.url),
  })
  const host = await readText('../lib/index.js')
  const client = await readText('../lib/client.js')
  const pkg = JSON.parse(await readText('../package.json'))
  const packageId = (await import('../lib/index.js')).PACKAGE_ID
  assert.equal(packageId, pkg.name, 'Host PACKAGE_ID must match package.json')
  assert.match(host, /from '\.\.\/src\/index\.js'/)
  assert.match(client, /window\.__ModuleLoader__\.load/)
  const moduleLoaderId = client.match(/window\.__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"/)?.[1]
  assert.equal(moduleLoaderId, pkg.name, 'client ModuleLoader ID must match package.json')
})

test('Host entry imports under the package ESM contract used by the supported dsh release', async () => {
  await execFileAsync(process.execPath, ['scripts/build.mjs'], {
    cwd: new URL('..', import.meta.url),
  })
  const host = await import(`../lib/index.js?host-contract=${Date.now()}`)
  const pkg = JSON.parse(await readText('../package.json'))
  assert.equal(host.PACKAGE_ID, pkg.name)
  assert.equal(host.THEME_PLUGIN_ID, 'dsh-theme-prts')
  assert.notEqual(host.PACKAGE_ID, host.THEME_PLUGIN_ID)
  assert.equal(typeof host.apply, 'function')
  assert.deepEqual(host.inject, ['tools','attachments','connection','webServer'])
})

test('ships the exact P.R.T.S. original avatar used by the startup sequence', async () => {
  const bytes = await readBytes('../src/assets/prts-original-avatar.png')
  assert.ok(bytes, 'P.R.T.S. original avatar should exist')
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.equal(bytes.readUInt32BE(16), 180)
  assert.equal(bytes.readUInt32BE(20), 180)
  assert.equal(bytes[25], 6, 'P.R.T.S. avatar must retain its RGBA transparency')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'b6102ebf0517423d8ab36702ee3c0d12cc8f3c256366753d93aeae6236182322')
})


test('ships the five unmodified faction emblems published by the official Arknights page', async () => {
  const expected = {
    'rhodes-island.png': 'f6faa9b6dedc3cf091f686d1278e9b6738c4981da27c63f1bcd39e05114eed75',
    'lungmen.png': 'f1109e139cbc50b97cbdd032b1e73d5c351c71a3fc5a3f35211d74de63197c73',
    'penguin-logistics.png': 'c155ab4290c779a42bf57415009b49e76eddf14e1f03ebdcdcd5e8ae1c852650',
    'rhine-lab.png': '36df1ae2cbbef733b016511afdb255945febea599f9edf14f826c583b4c09c3a',
    'reunion.png': '464908dcb35e8aaa569b69eda2f944d286bfe38b7c41c5a81eb9ddfae7313e31',
  }
  for (const [file, hash] of Object.entries(expected)) {
    const bytes = await readBytes(`../src/assets/faction-emblems/${file}`)
    assert.ok(bytes, `official faction emblem should exist: ${file}`)
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
  }
})

test('removed cursor experiment has no implementation or dependency left in the package', async () => {
  const metadata = JSON.parse(await readText('../package.json'))
  const lock = JSON.parse(await readText('../package-lock.json'))
  for (const dependency of ['mouse-follower', 'gsap']) {
    assert.equal(metadata.devDependencies[dependency], undefined)
    assert.equal(metadata.dependencies[dependency], undefined)
    assert.equal(lock.packages[''].devDependencies[dependency], undefined)
    assert.equal(lock.packages['node_modules/' + dependency], undefined)
  }
  for (const path of ['../src/client/cursor-follower.js', '../src/client/cursor-semantics.js', '../src/vendor/mouse-follower/LICENSE']) {
    assert.equal(await readText(path), null)
  }
})

test('build embeds local CSS, emblems, and particle-field assets', async () => {
  await execFileAsync(process.execPath, ['scripts/build.mjs'], {
    cwd: new URL('..', import.meta.url),
  })
  await execFileAsync(process.execPath, ['--check', 'lib/client.js'], {
    cwd: new URL('..', import.meta.url),
  })
  const client = await readText('../lib/client.js')
  assert.match(client, /html\[data-dsh-prts\]/)
  assert.match(client, /emblem: "<svg/)
  const settingsImage = client.match(/settingsEmblem: "data:image\/png;base64,([^"]+)"/)
  assert.ok(settingsImage, 'native settings must use the original raster emblem, not the rail SVG')
  const originalEmblem = decodePngAlpha(await readBytes('../src/assets/faction-emblems/rhodes-island.png'))
  const embeddedEmblem = decodePngAlpha(Buffer.from(settingsImage[1], 'base64'))
  assert.equal(embeddedEmblem.width, originalEmblem.width)
  assert.equal(embeddedEmblem.height, originalEmblem.height)
  assert.deepEqual(embeddedEmblem.alpha, originalEmblem.alpha)
  assert.match(client, /data-prts-rail-brand/)
  assert.doesNotMatch(client, /aria-hidden="true">△/)
  for (const key of ['rhodes-island', 'lungmen', 'penguin-logistics', 'rhine-lab', 'reunion']) {
    assert.match(client, new RegExp(`"key":"${key}"`))
  }
  assert.match(client, /data:image\/png;base64,/)
  assert.match(client, /data-prts-ambient-layer/)
  assert.match(client, /data-prts-particle-layer/)
  assert.match(client, /function createParticleFieldAdapter\(/)
  assert.match(client, /function createHostGeometryAdapter\(/)
  assert.match(client, /function createLayoutStabilityDiagnostics\(/)
  assert.match(client, /emblemMasks:/)
  assert.match(client, /heroEmblemMask:/)
  assert.match(client, /"key":"rhodes-island-hero"/)
  assert.match(client, /"opticalScale":0\.94/)
  assert.match(client, /binary-rle-v1/)
  assert.match(client, /latticeHints/)
  assert.match(client, /function findOrthogonalLayout\(/)
  assert.doesNotMatch(client, /createBlueNoiseTargets|createLatticeTargets/)
  assert.equal((client.match(/data:image\/png;base64,/g) || []).length, 53, 'only native PRTS cursor assets, one cached radial refraction map, the original Rhodes Island settings emblem and the task-register heading stamp should be embedded')
  assert.ok(Buffer.byteLength(client) < 1.16 * 1024 * 1024 + 56320 + 4096 + 3072 + 20 * 1024 + 3 * 1024 + 1024 + 512 + 5120 + 2048 + 8 * 1024 + 9.5 * 1024 + 8 * 1024 + 11 * 1024 + 9 * 1024 + 10 * 1024 + 1536 + 1536 + 3.5 * 1024 + 6 * 1024 + 11 * 1024 + 4 * 1024 + 14 * 1024 + 12 * 1024 + 6 * 1024 + 3 * 1024 + 2 * 1024 + 15 * 1024 + 12 * 1024 + 12 * 1024 + 9 * 1024 + 7 * 1024 + 4 * 1024, 'browser bundle should stay within the material budget plus 55 KiB for file drops, replacement previews, transfer card states, sticky process headers, reorder motion, corner feedback, avatar synchronization background adaptation, configurable corner colors, interaction scheduling optimizations and bounded reply previews and independent day/night palettes and themed color editor and persistent linked palettes and source migration, plus 20 KiB for page-rendered form controls, compact palette, cursor descriptions and avatar confirmation, plus 3 KiB for the native cursor entry and retained shared cursor assets, plus 4 KiB for adaptive card transitions and bounded crossfades and 3 KiB for the AI tool guides and read-only status instructions, plus 1 KiB for pre-paint composer material handoff, plus 0.5 KiB for isolated sidebar motion and menu-aware flow suspension, plus 5 KiB for scoped popup updates, restart cleanup and inline quote isolation, plus 2 KiB for reply-aware avatar invalidation and 8 KiB for build-time selector indexing, plus 9.5 KiB for bounded fixed-origin click ripples, cached tapered wave textures, idle warmup, shadow-isolated feedback and local wave interference, plus 8 KiB for one build-time radial displacement map and bounded backdrop refraction, plus 11 KiB for independent day/night spine palettes, shared-mode settings and a scoped reset, plus 9 KiB for semantic settings groups, full-width title bands, permission card, subordinate tool guides and grouped preview controls, plus 10 KiB for independent card-height controls, automatic sizing, persisted custom ranges and responsive mode choices, plus 1.5 KiB for native automatic card-focus styling, plus 1.5 KiB for nested sidebar visibility and scroll cancellation, plus 3.5 KiB for scoped right sidebar and embedded file-search materials, plus 6 KiB for credential menu decoration, single-plate translucent materials and selection styles, plus 11 KiB for three outlined display typefaces with reusable glyphs, palette-aware masks and anchored system-menu categorization, plus 4 KiB for the continuous status preview tray, its measured header inset and shared frosted preview materials, plus 14 KiB for the responsive native settings dossier, reversible decorations and native category synchronization without form overrides, plus 12 KiB for the static file-jacket frame, live page numbering, same-category animation guards and losslessly embedded original Rhodes Island emblem, plus 6 KiB for CSS-only question archives with native replies and shared day/night materials, plus 3 KiB for bounded on-demand text regions, local invalidation and cached fragment geometry, plus 2 KiB for CSS-only settings text cursors and control exclusions, plus 15 KiB for reversible mission-dispatch decoration, compact native notification cards and interruptible disclosure transitions, plus 12 KiB for the CSS-only punched terminal tape with real perforations, plus 12 KiB for the CSS-only task register and its heading stamp, plus 9 KiB for the precomputed sidebar electricity animation and its style setting, plus 7 KiB for three session pin designs and their picker, plus 4 KiB for the simulated grain bed and shared path playback')
  assert.doesNotMatch(client, /PrtsFollower|MouseFollower|createFollowerCursorAdapter|createCursorSemantics|data-prts-follower-visible|prts-cursor-follower|--prts-source-cursor/)
  assert.match(client, /const createCursorAdapter = PrtsNativeCursor\.createCursorAdapter/)
  assert.doesNotMatch(client, /function indexCssSelectors\(/)
  assert.doesNotMatch(client, /createRhodesFallbackTargets/)
  assert.doesNotMatch(client, /topographic-map\.svg|topographic-tech\.svg|data-prts-terrain-layer/)
  assert.doesNotMatch(client, /Amiya|阿米娅|dossier|data-prts-details-toggle/i)
})

test('build bundles the real browser plugin and settings modules', async () => {
  await execFileAsync(process.execPath, ['scripts/build.mjs'], {
    cwd: new URL('..', import.meta.url),
  })
  const client = await readText('../lib/client.js')
  assert.match(client, /const inject = \['slots', 'theme'\]/)
  assert.match(client, /function applyPrtsPlugin\(ctx, environment\)/)
  assert.match(client, /function resolveRc7Regions\(document, report = \(\) => \{\}\)/)
  assert.match(client, /function projectHarnessStatus\(\{/)
  assert.match(client, /function createHarnessStatusSource\(/)
  assert.match(client, /function mountFileDrop\(/)
  assert.match(client, /function createComposerGlassAdapter\(/)
  assert.match(client, /PrtsGlassSurface\.default, \{\s*width: '100%', height: '100%',\s*refraction: false,/s)
  assert.match(client, /function createAssistantGlassAdapter\(/)
  assert.match(client, /function createConversationControlAdapter\(/)
  assert.doesNotMatch(client, /function createConversationScaleAdapter\(/)
  assert.doesNotMatch(client, /--turn-natural-height/)
  assert.match(client, /function createSidebarControlAdapter\(/)
  assert.match(client, /function createPrtsUiStore\(/)
  assert.match(client, /function createSettingsPage\(React, meta/)
  assert.match(client, /function createOperationsShell\(/)
  assert.match(client, /function createPrtsStartupSequence\(/)
  assert.match(client, /data-prts-startup-progress/)
  assert.doesNotMatch(client, /function createDetailsPanel\(React/)
  assert.doesNotMatch(client, /function createDrawerController\(/)
  assert.doesNotMatch(client, /function createTacticalShell\(/)
  assert.match(client, /function createParticleFieldAdapter\(/)
  assert.match(client, /require\('@deepseek-ai\/dsh-client-store'\)/)
  assert.doesNotMatch(client, /@deepseek-ai\/dsh-client-runtime/)
  assert.doesNotMatch(client, /settings\.general\.item/)
  assert.doesNotMatch(client, /ctx\.slots\.inject\(['"]settings\.general\.item['"]/)
  assert.doesNotMatch(client, /^import /m)
  assert.doesNotMatch(client, /watchHarnessStatus|data-prts-source/)
  assert.doesNotMatch(client, /^export /m)
})

test('package manifest exposes only the installable plugin and user-facing documentation', async () => {
  const pkg = JSON.parse(await readText('../package.json'))
  assert.deepEqual(pkg.files, [
    'lib',
    'src',
    'cordis.patch.yml',
    'README.md',
    'README.en.md',
    'CHANGELOG.md',
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'THIRD_PARTY_NOTICES.zh-CN.md',
  ])
  for (const required of [
    '../lib/client.js',
    '../lib/index.js',
    '../cordis.patch.yml',
    '../src/client/operations-shell-v2.js',
    '../src/client/assistant-glass-adapter.js',
    '../src/client/host-geometry-adapter.js',
    '../src/styles/prts.css',
    '../src/assets/rhodes-dsh.svg',
    '../src/client/startup-sequence.js',
    '../src/styles/startup-sequence.css',
    '../src/assets/prts-original-avatar.png',
    '../README.md',
    '../README.en.md',
    '../CHANGELOG.md',
    '../LICENSE',
    '../THIRD_PARTY_NOTICES.md',
  ]) assert.ok(await readBytes(required), `package file missing ${required}`)
  for (const retired of [
    '../src/client/operations-shell.js',
    '../src/client/details-panel.js',
    '../src/client/drawer-controller.js',
    '../src/client/theme-settings-overlay.js',
    '../src/client/conversation-scale-adapter.js',
    '../src/styles/conversation-scale.css',
    '../src/styles/native-turn-rail.css',
    '../src/assets/amiya-operator-portrait.png',
    '../src/assets/class-icons.svg',
  ]) assert.equal(await readBytes(retired), null, `retired file still present: ${retired}`)
})
