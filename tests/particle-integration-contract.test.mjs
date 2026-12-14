import assert from 'node:assert/strict'
import test from 'node:test'
import { loadBrowserModule } from './helpers/browser-module.mjs'

import { normalizePreferences } from '../src/client/preferences.js'
import { createSettingsPage } from '../src/client/settings-page.js'

test('drops legacy contour controls while preserving the selected ambient texture mode', () => {
  const migrated = normalizePreferences({
    version: 1,
    enabled: true,
    texture: 'restrained',
    contourLight: '#abcdef',
    contourDark: '#fedcba',
    contourOpacity: 0.5,
  })
  assert.equal(migrated.texture, 'restrained')
  assert.equal(Object.hasOwn(migrated, 'contourLight'), false)
  assert.equal(Object.hasOwn(migrated, 'contourDark'), false)
  assert.equal(Object.hasOwn(migrated, 'contourOpacity'), false)
})

test('plugin settings remain a minimal host surface without removed contour controls', () => {
  const React = { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }) }
  const Page = createSettingsPage(React)
  const preferences = normalizePreferences({ enabled: true })
  const tree = Page({
    useStore: select => select({ preferences }),
    updatePreference() {},
    resetPreferenceGroup() {},
    resetPreferences() {},
  })
  const text = []
  const visit = node => {
    if (typeof node === 'string') text.push(node)
    else if (node && typeof node === 'object') for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  assert.ok(text.includes('完整外观设置位于主界面左上角的罗德岛徽记。'))
  assert.ok(text.includes('启用 P.R.T.S. 主题'))
  assert.ok(text.includes('播放启动动画'))
  for (const removed of ['仿等高线', '等高线颜色', '日间颜色', '夜间颜色', '等高线强度']) {
    assert.equal(text.includes(removed), false)
  }
})

test('the browser module supplies particle layers and the five original emblems', t => {
  const { client, ctx, document } = loadBrowserModule(t)
  client.apply(ctx)
  for (const layer of ['ambient', 'particle']) {
    const selector = `[data-prts-${layer}-layer]`
    assert.ok(client.cssText.includes(selector))
    assert.ok(document.querySelector(selector))
  }
  assert.doesNotMatch(client.cssText, /data-prts-terrain-layer|topographic-map\.svg|topographic-tech\.svg/)
  assert.deepEqual(Array.from(client.assets.emblems, entry => entry.key),
    ['rhodes-island', 'lungmen', 'penguin-logistics', 'rhine-lab', 'reunion'])
})
