import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loadBrowserModule } from './helpers/browser-module.mjs'
import { PARTICLE_DENSITY_PROFILES } from '../src/client/particle-field-adapter.js'
import { decodePngAlpha } from '../scripts/png-alpha.mjs'
import { dshFixtureVersions, matchesDshRange } from './helpers/dsh-versions.mjs'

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

test('allows 0.3.0 and 0.4.0 RC builds while keeping earlier prereleases and stable releases out', () => {
  for (const version of dshFixtureVersions) {
    assert.equal(matchesDshRange(version), true, version)
  }
  for (const version of ['0.2.2-rc.5', '0.3.0-alpha.4', '0.3.0-beta.1', '0.3.0-rc.0',
    '0.3.0', '0.3.1-alpha.1', '0.3.1-rc.1', '0.3.1',
    '0.4.0-alpha.3', '0.4.0-beta.1', '0.4.0-rc.0', '0.4.0', '0.4.1-rc.1', '0.5.0-rc.1']) {
    assert.equal(matchesDshRange(version), false, version)
  }
})

test('declares the DSH engine range and keeps package metadata in sync', async () => {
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
    dsh: '>=0.3.0-rc.1 <0.3.0 || >=0.4.0-rc.1 <0.4.0',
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

test('dsh.dataDirs lists the three asset directories created under DSH_HOME', async t => {
  const { dsh } = JSON.parse(await readText('../package.json'))
  assert.equal(dsh.dataDirsVersion, 2)
  const directories = ['avatars', 'backgrounds', 'emblems']
  assert.equal(dsh.dataDirs.length, directories.length)

  const { apply } = await import('../lib/index.js')
  const home = await mkdtemp(join(tmpdir(), 'prts-data-dirs-'))
  const previous = process.env.DSH_HOME
  const cleanups = []
  process.env.DSH_HOME = home
  t.after(async () => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    for (const dispose of cleanups) await dispose()
    await rm(home, { recursive: true, force: true })
  })
  const register = () => () => {}
  await apply({
    inject() {}, on: register, attachments: {}, connection: {},
    tools: { register }, webServer: { register }, effect: setup => cleanups.push(setup()),
  })

  for (const name of directories) {
    const area = dsh.dataDirs.find(entry => entry.id === `theme-prts-${name}`)
    assert.ok(area, name)
    assert.equal(area.root, 'dshHome')
    assert.equal(area.path, `plugins/dsh-theme-prts/${name}`)
    assert.ok((await stat(join(home, area.path))).isDirectory(), area.path)
    assert.equal(area.role, 'assets')
    assert.deepEqual(area.exclude, ['*.tmp'])
    assert.match(area.label.zh, /\S/)
    assert.match(area.label.en, /\S/)
  }
})

test('the DSH factory registers the package ID and isolates module instances', async t => {
  const { id, factory, client, imports } = loadBrowserModule(t)
  assert.equal(id, JSON.parse(await readText('../package.json')).name)
  assert.deepEqual([...client.inject], ['slots', 'theme'])
  assert.equal(typeof client.applyPrtsPlugin, 'function')
  assert.deepEqual(imports, [], 'host dependencies are resolved only when applying the plugin')
  const other = factory(() => assert.fail('unexpected eager import'))
  assert.notEqual(other.assets, client.assets)
  assert.notEqual(other.applyPrtsPlugin, client.applyPrtsPlugin)
  assert.ok(Object.isFrozen(client.assets))
})

test('Host entry imports under the package ESM contract used by the supported dsh release', async () => {
  const host = await import('../lib/index.js')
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

test('the built module provides intact images, particle masks, cursor frames and notices', async t => {
  const { client: { assets, cssText }, source } = loadBrowserModule(t)
  assert.match(cssText, /html\[data-dsh-prts\]/)
  assert.match(assets.emblem, /^<svg/)
  assert.match(assets.settingsEmblem, /^data:image\/png;base64,/)
  const original = decodePngAlpha(await readBytes('../src/assets/faction-emblems/rhodes-island.png'))
  const embedded = decodePngAlpha(Buffer.from(assets.settingsEmblem.split(',')[1], 'base64'))
  assert.equal(embedded.width, original.width)
  assert.equal(embedded.height, original.height)
  assert.deepEqual(embedded.alpha, original.alpha)
  assert.equal(assets.prtsEmblem, 'data:image/png;base64,' + (await readBytes('../src/assets/prts-original-avatar.png')).toString('base64'))
  assert.deepEqual(Array.from(assets.emblemMasks, mask => mask.key), Array.from(assets.emblems, item => item.key))
  assert.equal(assets.heroEmblemMask.key, 'rhodes-island-hero')
  assert.equal(assets.heroEmblemMask.opticalScale, .94)
  for (const mask of [...assets.emblemMasks, assets.heroEmblemMask]) {
    assert.equal(mask.encoding, 'binary-rle-v1')
    assert.ok(mask.width > 0 && mask.height > 0 && Buffer.from(mask.alpha, 'base64').length > 0)
    assert.deepEqual(Object.keys(mask.latticeHints), Object.keys(PARTICLE_DENSITY_PROFILES))
    for (const hint of Object.values(mask.latticeHints)) assert.ok(hint.pitch > 0)
  }
  for (const cursor of [assets.cursor, assets.cursor.link]) {
    for (const frame of [...cursor.press, ...cursor.release]) {
      assert.match(frame.url, /^data:image\/png;base64,/)
      assert.ok(frame.duration > 0)
    }
  }
  assert.equal(((cssText + JSON.stringify(assets)).match(/data:image\/png;base64,/g) || []).length, 53)
  assert.ok(Buffer.byteLength(source) < 1490 * 1024, 'browser bundle must fit within 1490 KiB')
  for (const path of ['src/vendor/react-bits/LICENSE.md', 'node_modules/markdown-it/LICENSE',
    'node_modules/entities/LICENSE', 'node_modules/linkify-it/LICENSE', 'node_modules/mdurl/LICENSE',
    'node_modules/punycode.js/LICENSE-MIT.txt', 'node_modules/uc.micro/LICENSE.txt']) {
    assert.ok(source.includes(await readText('../' + path)), path)
  }
  assert.doesNotMatch(cssText, /--turn-natural-height|data-prts-follower-visible|prts-cursor-follower|--prts-source-cursor|data-prts-details-toggle/)
})

for (const version of dshFixtureVersions) {
  test(`built client mounts and removes the shell under DSH ${version}`, t => {
    const { client, ctx, document, slots, imports, dispose } = loadBrowserModule(t, version)
    client.apply(ctx)
    assert.deepEqual(imports, ['react', '@deepseek-ai/dsh-client-store'])
    const { options, component } = slots.get('prts-appearance')
    assert.equal(options.name, 'settings.section')
    const state = options.store.init()
    assert.equal(state.preferences.enabled, true)
    const page = component({ useStore: select => select(state) })
    assert.match(JSON.stringify(page), /启用 P.R.T.S. 主题/)
    assert.equal(document.documentElement.dataset.prtsScheme, 'dark')
    assert.equal(document.querySelectorAll('[data-prts-shell]').length, 1)
    assert.ok(document.querySelector('[data-prts-rail-brand] svg'))
    document.querySelector('[data-prts-rail-brand]').click()
    assert.ok(document.querySelector('[data-prts-theme-settings][open]'))
    dispose()
    assert.equal(document.querySelector('[data-prts-shell], [data-prts-theme-settings], [data-prts-cursor-feedback]'), null)
    assert.equal(document.documentElement.hasAttribute('data-dsh-prts'), false)
  })
}

test('package manifest exposes only the installable plugin and user-facing documentation', async () => {
  const pkg = JSON.parse(await readText('../package.json'))
  assert.deepEqual(pkg.files, [
    'lib',
    'src',
    'cordis.patch.yml',
    'README.md',
    'README.en.md',
    'docs/guide.md',
    'docs/guide.en.md',
    'CHANGELOG.md',
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'THIRD_PARTY_NOTICES.zh-CN.md',
  ])
  for (const required of [
    '../lib/client.js',
    '../lib/index.js',
    '../lib/session-sand.png',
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
    '../docs/guide.md',
    '../docs/guide.en.md',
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
