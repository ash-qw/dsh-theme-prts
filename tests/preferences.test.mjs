import assert from 'node:assert/strict'
import test from 'node:test'

import * as api from '../src/client/preferences.js'

test('normalizes unsupported values into the disabled version-twelve defaults', () => {
  assert.deepEqual(
    api.normalizePreferences({ enabled: 'yes', scheme: 'neon', dossier: 0 }),
    api.DEFAULT_PREFERENCES,
  )
  assert.equal(api.DEFAULT_PREFERENCES.version, 12)
  assert.equal(api.DEFAULT_PREFERENCES.railDefaultHidden, false)
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlow, true)
  assert.equal(api.DEFAULT_PREFERENCES.sessionGlow, true)
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlowPalette, 'triad')
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlowColorBack, '#f7ddeb')
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlowColorCore, '#65ddb0')
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlowColorFront, '#6eb7f3')
  assert.equal(api.DEFAULT_PREFERENCES.sessionFlowSpeed, 1)
  assert.equal(Object.hasOwn(api.DEFAULT_PREFERENCES, 'glassEnabled'), false)
  assert.equal(Object.hasOwn(api.DEFAULT_PREFERENCES, 'glassHighlight'), false)
})

test('motion defaults and legacy full follow the system until explicitly overridden', () => {
  assert.equal(api.DEFAULT_PREFERENCES.motion, 'system')
  for (const motion of ['system', 'on', 'reduced']) assert.equal(api.normalizePreferences({ motion }).motion, motion)
  for (const motion of ['full', 'invalid']) assert.equal(api.normalizePreferences({ motion }).motion, 'system')
})

test('uses one four-state glass preference while migrating version-one controls', () => {
  assert.equal(api.DEFAULT_PREFERENCES.glass, 'standard')
  assert.equal(api.normalizePreferences({ version: 2, glass: 'off' }).glass, 'off')
  assert.equal(api.normalizePreferences({ version: 2, glass: 'soft' }).glass, 'soft')
  assert.equal(api.normalizePreferences({ version: 1, glass: 'liquid' }).glass, 'clear')
  assert.equal(api.normalizePreferences({ version: 1, glassEnabled: false, glass: 'clear' }).glass, 'off')
  assert.equal(api.normalizePreferences({ version: 1, glassEnabled: true, glass: 'clear' }).glass, 'clear')
  const migrated = api.normalizePreferences({ version: 1, glassHighlight: false })
  assert.equal(Object.hasOwn(migrated, 'glassEnabled'), false)
  assert.equal(Object.hasOwn(migrated, 'glassHighlight'), false)
})

test('keeps the conversation theme switch independent from visual presets', () => {
  assert.equal(api.DEFAULT_PREFERENCES.conversationStyle, 'native')
  assert.equal(api.normalizePreferences({ version: 8 }).conversationStyle, 'native')
  assert.equal(api.normalizePreferences({ version: 12, conversationStyle: 'unsupported' }).conversationStyle, 'native')

  const deckChat = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'conversationStyle', 'deck-chat')
  assert.equal(deckChat.conversationStyle, 'deck-chat')
  assert.equal(deckChat.preset, 'standard-tactical')
  assert.equal(api.applyVisualPreset(deckChat, 'quiet-reading').conversationStyle, 'deck-chat')
  assert.equal(api.resetPreferenceGroup(deckChat, 'conversation').conversationStyle, 'native')
})

test('preserves every available session pin and falls back to Chi Xiao for retired designs', () => {
  const data = new Map()
  const storage = { setItem: (key, value) => data.set(key, value), getItem: key => data.get(key) }
  for (const sessionPinStyle of Object.keys(api.SESSION_PIN_STYLES)) {
    const saved = api.savePreferences(storage, { version: 12, sessionPinStyle })
    assert.equal(saved.sessionPinStyle, sessionPinStyle)
    assert.equal(api.loadPreferences(storage).sessionPinStyle, sessionPinStyle)
    assert.equal(api.resetPreferenceGroup(saved, 'navigation').sessionPinStyle, 'chixiao')
  }
  for (const sessionPinStyle of ['shuriken', 'quarrel', 'harpoon', 'nearl', 'theresa', 'mon3tr', 'unknown']) {
    assert.equal(api.normalizePreferences({ version: 12, sessionPinStyle }).sessionPinStyle, 'chixiao')
  }
})

test('loads and migrates a complete version-one payload without losing independent choices', () => {
  const legacy = {
    version: 1,
    enabled: true,
    preset: 'custom',
    dossier: false,
    texture: 'full',
    glassEnabled: true,
    glass: 'clear',
    glassHighlight: false,
    motion: 'full',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particlePattern: 'organic',
  }
  const migrated = api.loadPreferences({ getItem: () => JSON.stringify(legacy) })
  assert.deepEqual(migrated, {
    cardHeightMode: 'auto',
    workspaceCardHeight: 36,
    sessionCardHeight: 36,
    cornerColorLinked: false,
    cornerColorSource: 'dark',
    cornerColor: '#f0c800',
    cornerCustomColor: '#f0c800',
    cornerColorLight: '#f0c800',
    cornerCustomColorLight: '#f0c800',
    workspaceSpineColor: 'auto',
    sessionSpineColor: 'auto',
    currentSessionSpineColor: 'auto',
    workspaceSpineColorLight: 'auto',
    sessionSpineColorLight: 'auto',
    currentSessionSpineColorLight: 'auto',
    workspaceSpineCustomColor: '#33ccff',
    workspaceSpineCustomColorLight: '#33ccff',
    sessionSpineCustomColor: '#5e6a70',
    sessionSpineCustomColorLight: '#65727a',
    currentSessionSpineCustomColor: '#ffcc00',
    currentSessionSpineCustomColorLight: '#ffcc00',
    spineColorLinked: false,
    spineColorSource: 'dark',
    version: 12,
    enabled: true,
    preset: 'custom',
    texture: 'full',
    glass: 'clear',
    motion: 'system',
    bootAnimation: true,
    permissionSignal: true,
    permissionSignalLight: false,
    signalMode: 'full',
    signalCooldown: 30,
    signalFrequency: 15,
    signalMeanMinutes: 30,
    composerGlass: false,
    backgroundMode: 'off',
    backgroundDim: .45,
    heroContrast: true,
    sidebarOpacity: .06,
    rightSidebarOpacity: .06,
    railOpacity: .3,
    bakerOpacity: .5,
    classicUserOpacity: .5,
    sidebarBlur: 8,
    rightSidebarBlur: 8,
    railBlur: 12,
    bakerBlur: 8,
    classicUserBlur: 8,
    cursor: 'prts',
    conversationParticleDensity: 'standard',
    heroParticleDensity: 'dense',
    particleTraversalSpeed: 1,
    particlePattern: 'orthogonal',
    railDefaultHidden: false,
    sessionFlow: true,
    sessionFlowStyle: 'resonance',
    sessionPlayback: 'auto',
    sessionPinStyle: 'chixiao',
    sessionGlow: true,
    sessionFlowPalette: 'triad',
    sessionSandPalette: 'royal',
    sessionSandPaletteLight: 'royal',
    sessionSandCustomColorLight: '#000000',
    sessionSandColorLinked: true,
    sessionSandColorSource: 'dark',
    sessionSandCustomColor: '#ffffff',
    sessionFlowColorBack: '#f7ddeb',
    sessionFlowColorCore: '#65ddb0',
    sessionFlowColorFront: '#6eb7f3',
    sessionFlowCustomColorBack: '#f7ddeb',
    sessionFlowCustomColorCore: '#65ddb0',
    sessionFlowCustomColorFront: '#6eb7f3',
    sessionFlowSpeed: 1,
    conversationStyle: 'native',
    bakerGroupAvatars: true,
    bakerLoading: false,
    conversationEmblem: true,
    workspaceOrganizer: true,
    workspacePresets: '[]',
    workspacePresetsOnly: false,
    sessionPreview: true,
    aiToolsEnabled: true,
    previewOngoing: true,
    previewTools: true,
    previewWarning: true,
    previewDone: true,
    previewDoubleClick: true, previewFollowOngoing: true, previewFollowWarning: false, previewReplyLimit: 5,
  })
})

test('keeps the current-session flow switch independent from visual presets', () => {
  const disabled = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'sessionFlow', false)
  assert.equal(disabled.sessionFlow, false)
  assert.equal(disabled.preset, 'standard-tactical')
  assert.equal(api.applyVisualPreset(disabled, 'quiet-reading').sessionFlow, false)
  assert.equal(api.normalizePreferences({ version: 12, sessionFlow: 'off' }).sessionFlow, true)
})

test('keeps the current-session glow switch independent from flow and visual presets', () => {
  const disabled = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'sessionGlow', false)
  assert.equal(disabled.sessionGlow, false)
  assert.equal(disabled.sessionFlow, true)
  assert.equal(disabled.preset, 'standard-tactical')
  assert.equal(api.applyVisualPreset(disabled, 'quiet-reading').sessionGlow, false)
  assert.equal(api.normalizePreferences({ version: 12, sessionGlow: 'off' }).sessionGlow, true)
})

test('normalizes and resets the session effect style, palette, and speed independently', () => {
  const customized = api.normalizePreferences({ version: 12, sessionFlowStyle: 'electric', sessionFlowPalette: 'amber', sessionFlowSpeed: 1.63 })
  assert.equal(customized.sessionFlowStyle, 'electric')
  assert.equal(api.normalizePreferences({ sessionFlowStyle: 'unknown' }).sessionFlowStyle, 'resonance')
  assert.equal(customized.sessionFlowPalette, 'amber')
  assert.equal(customized.sessionFlowSpeed, 1.75)
  assert.equal(customized.sessionFlowColorCore, '#f0c800')
  assert.equal(api.normalizePreferences({ version: 12, sessionFlowPalette: 'rainbow' }).sessionFlowPalette, 'triad')
  assert.equal(api.normalizePreferences({ version: 12, sessionFlowSpeed: 0 }).sessionFlowSpeed, 0.25)
  assert.equal(api.normalizePreferences({ version: 12, sessionFlowSpeed: 9 }).sessionFlowSpeed, 2)
  const customColor = api.updatePreferenceValue(customized, 'sessionFlowColorCore', '#123AbC')
  assert.equal(customColor.sessionFlowPalette, 'custom')
  assert.equal(customColor.sessionFlowColorBack, '#ffe6a3')
  assert.equal(customColor.sessionFlowColorCore, '#123abc')
  assert.equal(customColor.sessionFlowColorFront, '#ee8f42')
  assert.equal(api.updatePreferenceValue(customColor, 'sessionFlowColorCore', 'bad').sessionFlowColorCore, '#123abc')
  const rhodes = api.updatePreferenceValue(customColor, 'sessionFlowPalette', 'rhodes')
  assert.deepEqual(
    [rhodes.sessionFlowColorBack, rhodes.sessionFlowColorCore, rhodes.sessionFlowColorFront],
    ['#b9edf4', '#5ccddb', '#5a9ee6'],
  )
  const reset = api.resetPreferenceGroup(customized, 'conversation')
  assert.equal(reset.sessionFlowStyle, 'resonance')
  assert.equal(reset.sessionFlowPalette, 'triad')
  assert.deepEqual(
    [reset.sessionFlowColorBack, reset.sessionFlowColorCore, reset.sessionFlowColorFront],
    ['#f7ddeb', '#65ddb0', '#6eb7f3'],
  )
  assert.equal(reset.sessionFlowSpeed, 1)
})

test('session playback defaults to automatic, preserves the effect when off and resets with conversation settings', () => {
  const disabled = api.normalizePreferences({ sessionFlow: false, sessionFlowStyle: 'electric', sessionPlayback: 'invalid' })
  assert.equal(disabled.sessionPlayback, 'auto')
  assert.equal(disabled.sessionFlow, false)
  const eco = api.updatePreferenceValue(disabled, 'sessionPlayback', 'eco')
  assert.equal(eco.sessionFlow, true)
  assert.equal(eco.sessionFlowStyle, 'electric')
  assert.equal(eco.sessionPlayback, 'eco')
  assert.equal(api.resetPreferenceGroup(eco, 'conversation').sessionPlayback, 'auto')
  assert.deepEqual(api.updatePreferenceValue(eco, 'sessionPlayback', 'invalid'), eco)
  assert.deepEqual(api.updatePreferenceValue(eco, 'sessionPlayback', 'off'), { ...eco, sessionFlow: false })
})

test('falls back after malformed, unsupported, and unavailable storage', () => {
  assert.deepEqual(api.loadPreferences({ getItem: () => '{bad' }), api.DEFAULT_PREFERENCES)
  assert.deepEqual(api.loadPreferences({ getItem: () => JSON.stringify({ version: 99, enabled: true }) }), api.DEFAULT_PREFERENCES)
  assert.deepEqual(api.loadPreferences({ getItem: () => { throw new Error('blocked') } }), api.DEFAULT_PREFERENCES)
})

test('persists only the normalized version-twelve payload', () => {
  let written
  const storage = { setItem: (key, value) => { written = [key, value] } }
  const saved = api.savePreferences(storage, { version: 1, enabled: true, texture: 'off', glassEnabled: false })
  assert.equal(written[0], 'dsh.ui.prts.v1')
  assert.deepEqual(JSON.parse(written[1]), saved)
  assert.equal(saved.version, 12)
  assert.equal(saved.glass, 'off')
  assert.equal(Object.hasOwn(saved, 'glassEnabled'), false)
})

test('drops retired fields from legacy payloads', () => {
  const normalized = api.normalizePreferences({
    version: 1,
    texture: 'restrained',
    contourLight: '#ABCDEF',
    contourDark: 'white',
    contourOpacity: 0.719,
    glassHighlight: true,
    dossier: false,
  })
  assert.equal(normalized.texture, 'restrained')
  for (const key of ['dossier', 'contourLight', 'contourDark', 'contourOpacity', 'glassHighlight']) {
    assert.equal(Object.hasOwn(normalized, key), false)
  }
})

test('drops retired conversation scale preferences and keeps navigation reset scoped to the shell rail', () => {
  const normalized = api.normalizePreferences({
    version: 8,
    railDefaultHidden: true,
    conversationScaleMaxDistance: 184,
    conversationScaleFocusContrast: 100,
  })
  assert.equal(normalized.railDefaultHidden, true)
  assert.equal(Object.hasOwn(normalized, 'conversationScaleMaxDistance'), false)
  assert.equal(Object.hasOwn(normalized, 'conversationScaleFocusContrast'), false)
  const reset = api.resetPreferenceGroup(normalized, 'navigation')
  assert.equal(reset.railDefaultHidden, false)
})

test('normalizes, migrates, presets, and resets particle traversal speed independently', () => {
  assert.equal(api.normalizePreferences({ version: 7, particleTraversalSpeed: -1 }).particleTraversalSpeed, 0)
  assert.equal(api.normalizePreferences({ version: 7, particleTraversalSpeed: 0.62 }).particleTraversalSpeed, 0.5)
  assert.equal(api.normalizePreferences({ version: 7, particleTraversalSpeed: 1.88 }).particleTraversalSpeed, 2)
  assert.equal(api.normalizePreferences({ version: 7, particleTraversalSpeed: 99 }).particleTraversalSpeed, 2)
  assert.equal(api.normalizePreferences({ version: 7, particleTraversalSpeed: 'bad' }).particleTraversalSpeed, 1)
  assert.equal(api.loadPreferences({ getItem: () => JSON.stringify({ version: 6, enabled: true }) }).particleTraversalSpeed, 1)

  const edited = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'particleTraversalSpeed', 0.25)
  assert.equal(edited.particleTraversalSpeed, 0.25)
  assert.equal(edited.preset, 'standard-tactical')
  const quiet = api.applyVisualPreset(edited, 'quiet-reading')
  assert.equal(quiet.particleTraversalSpeed, 0.25)
  assert.equal(quiet.preset, 'quiet-reading')
  const reset = api.resetPreferenceGroup(quiet, 'particles')
  assert.equal(reset.particleTraversalSpeed, 1)
  assert.equal(reset.conversationParticleDensity, api.DEFAULT_PREFERENCES.conversationParticleDensity)
  assert.equal(reset.heroParticleDensity, api.DEFAULT_PREFERENCES.heroParticleDensity)
})

test('recognizes only the explicit safe-mode query', () => {
  assert.equal(api.isSafeMode('?prts-safe=1'), true)
  assert.equal(api.isSafeMode('?prts-safe=0'), false)
  assert.equal(api.isSafeMode('?mode=prts-safe'), false)
})

test('applies presets without changing independent navigation preferences', () => {
  const original = { ...api.DEFAULT_PREFERENCES, railDefaultHidden: true }
  const quiet = api.applyVisualPreset(original, 'quiet-reading')
  assert.equal(quiet.preset, 'quiet-reading')
  assert.equal(quiet.glass, 'soft')
  assert.equal(quiet.motion, 'reduced')
  assert.equal(quiet.railDefaultHidden, true)
  const standard = api.applyVisualPreset(quiet, 'standard-tactical')
  assert.equal(standard.preset, 'standard-tactical')
  const visualEdit = api.updatePreferenceValue(standard, 'texture', 'off')
  assert.equal(visualEdit.preset, 'custom')
})

test('resets independent settings groups without changing unrelated preferences', () => {
  const current = {
    ...api.DEFAULT_PREFERENCES,
    enabled: true,
    preset: 'custom',
    texture: 'off',
    glass: 'clear',
    motion: 'reduced',
    bootAnimation: false,
  }
  const background = api.resetPreferenceGroup(current, 'background')
  assert.equal(background.texture, 'full')
  assert.equal(background.glass, 'clear')
  const material = api.resetPreferenceGroup(background, 'material')
  assert.equal(material.glass, 'standard')
  assert.equal(material.motion, 'reduced')
  const accessibility = api.resetPreferenceGroup(material, 'accessibility')
  assert.equal(accessibility.motion, 'system')
  assert.equal(accessibility.bootAnimation, true)
  assert.equal(accessibility.enabled, true)
})

test('migrates retired algorithms into one orthogonal density pair', () => {
  const migrated = api.normalizePreferences({
    version: 2,
    preset: 'custom',
    particlePattern: 'hex',
    particleDensities: {
      hex: { conversation: 'dense', hero: 'ultra' },
      orthogonal: { conversation: 'sparse', hero: 'light' },
    },
  })
  assert.equal(migrated.version, 12)
  assert.equal(migrated.particlePattern, 'orthogonal')
  assert.equal(migrated.conversationParticleDensity, 'dense')
  assert.equal(migrated.heroParticleDensity, 'ultra')
  assert.equal(Object.hasOwn(migrated, 'particleDensities'), false)
})

test('particle edits unlink presets while retired pattern edits are ignored', () => {
  let preferences = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'heroParticleDensity', 'ultra')
  assert.equal(preferences.preset, 'custom')
  assert.equal(preferences.heroParticleDensity, 'ultra')
  preferences = api.updatePreferenceValue(preferences, 'conversationParticleDensity', 'dense')
  preferences = api.updatePreferenceValue(preferences, 'particlePattern', 'organic')
  assert.equal(preferences.particlePattern, 'orthogonal')
  assert.equal(preferences.conversationParticleDensity, 'dense')
  assert.equal(preferences.heroParticleDensity, 'ultra')
  const restored = api.applyVisualPreset(preferences, 'standard-tactical')
  assert.equal(restored.particlePattern, 'orthogonal')
  assert.equal(restored.conversationParticleDensity, 'sparse')
  assert.equal(restored.heroParticleDensity, 'light')
})

test('maps the three particle detail levels onto the compatible density fields', () => {
  const compact = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'particleDetail', 'compact')
  assert.equal(compact.conversationParticleDensity, 'sparse')
  assert.equal(compact.heroParticleDensity, 'light')
  assert.equal(api.resolveParticleDetail(compact), 'compact')

  const standard = api.updatePreferenceValue(compact, 'particleDetail', 'standard')
  assert.equal(standard.conversationParticleDensity, 'light')
  assert.equal(standard.heroParticleDensity, 'standard')
  assert.equal(api.resolveParticleDetail(standard), 'standard')

  const precise = api.updatePreferenceValue(standard, 'particleDetail', 'precise')
  assert.equal(precise.conversationParticleDensity, 'dense')
  assert.equal(precise.heroParticleDensity, 'ultra')
  assert.equal(api.resolveParticleDetail(precise), 'precise')
})

test('derives the active preset from actual visual parameters', () => {
  const custom = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'texture', 'off')
  assert.equal(custom.preset, 'custom')
  const restored = api.updatePreferenceValue(custom, 'texture', api.DEFAULT_PREFERENCES.texture)
  assert.equal(restored.preset, 'standard-tactical')
  const quiet = api.applyVisualPreset(restored, 'quiet-reading')
  assert.equal(api.normalizePreferences({ ...quiet, preset: 'custom' }).preset, 'quiet-reading')
})

test('reports whether normalized preferences reached persistent storage', () => {
  let written
  const success = api.persistPreferences({ setItem(key, value) { written = [key, value] } }, { ...api.DEFAULT_PREFERENCES, enabled: true })
  assert.equal(success.persisted, true)
  assert.equal(success.preferences.enabled, true)
  assert.equal(written[0], api.PRTS_STORAGE_KEY)

  const failure = api.persistPreferences({ setItem() { throw new Error('blocked') } }, { ...api.DEFAULT_PREFERENCES, glass: 'clear' })
  assert.equal(failure.persisted, false)
  assert.equal(failure.preferences.glass, 'clear')
})


test('Baker avatar grouping is independently persisted and reset with conversation settings', () => {
  const disabled = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'bakerGroupAvatars', false)
  assert.equal(disabled.bakerGroupAvatars, false)
  assert.equal(api.normalizePreferences(JSON.parse(JSON.stringify(disabled))).bakerGroupAvatars, false)
  assert.equal(api.DEFAULT_PREFERENCES.bakerGroupAvatars, true)
})

test('conversation emblem preference defaults on and persists when disabled', () => {
  assert.equal(api.normalizePreferences({}).conversationEmblem, true)
  const preferences = api.updatePreferenceValue(api.DEFAULT_PREFERENCES, 'conversationEmblem', false)
  assert.equal(api.normalizePreferences(JSON.parse(JSON.stringify(preferences))).conversationEmblem, false)
})

test('preview reply limits default to five and accept finite presets or unlimited',()=>{
  for(const [input,expected] of [[undefined,5],[null,5],['5',5],[10,10],[0,0],['0',0],[-1,5],[500,5]]) {
    assert.equal(api.normalizePreferences({previewReplyLimit:input}).previewReplyLimit,expected)
  }
})

test('Baker loading is opt-in and persists independently of conversation theme', () => {
  assert.equal(api.normalizePreferences({}).bakerLoading, false)
  assert.equal(api.normalizePreferences({ bakerLoading: true, conversationStyle: 'deck-chat' }).bakerLoading, true)
  assert.equal(api.normalizePreferences({ bakerLoading: true, conversationStyle: 'native' }).bakerLoading, true)
  assert.equal(api.normalizePreferences({ bakerLoading: 'true' }).bakerLoading, false)
})

 test('tool previews default on and preserve an explicit opt-out',()=>{
  assert.equal(api.normalizePreferences({}).previewTools,true)
  assert.equal(api.normalizePreferences({previewTools:'false'}).previewTools,true)
  const changed=api.updatePreferenceValue(api.DEFAULT_PREFERENCES,'previewTools',false)
  assert.equal(api.normalizePreferences(JSON.parse(JSON.stringify(changed))).previewTools,false)
 })

test('AI tools default on and can be disabled independently of visual settings',()=>{
  assert.equal(api.normalizePreferences({}).aiToolsEnabled,true)
  const changed=api.updatePreferenceValue(api.DEFAULT_PREFERENCES,'aiToolsEnabled',false)
  assert.equal(api.normalizePreferences(JSON.parse(JSON.stringify(changed))).aiToolsEnabled,false)
  assert.equal(api.resetPreferenceGroup(changed,'navigation').aiToolsEnabled,false)
  assert.equal(api.resetPreferenceGroup(changed,'aiTools').aiToolsEnabled,true)
})

test('palette migration, independent custom memory and linked palette', () => {
 const old=api.normalizePreferences({cornerColor:'#112233',cornerCustomColor:'#445566'})
 assert.equal(old.cornerColorLight,'#112233')
 assert.equal(old.cornerCustomColorLight,'#445566')
 const edited=api.updatePreferenceValue(old,'cornerCustomColorLight','#abcdef')
 assert.equal(edited.cornerColor,'#112233')
 const preset=api.updatePreferenceValue(edited,'cornerColorLight','#ffffff')
 const synced=api.updatePreferenceValue(preset,'cornerColorLink','light')
 assert.equal(synced.cornerColorLight,'#ffffff')
 assert.equal(synced.cornerColorSource,'light')
 assert.equal(synced.cornerColor,'#112233')
 assert.equal(synced.cornerCustomColorLight,'#abcdef')
 assert.equal(synced.cornerCustomColor,'#445566')
 assert.deepEqual(api.normalizePreferences(JSON.parse(JSON.stringify(synced))),synced)
})


test('linked mode references its source without copying or overwriting the other palette', () => {
 for (const mode of ['light','dark']) {
   const colorKey=mode==='light'?'cornerColorLight':'cornerColor'
   const customKey=mode==='light'?'cornerCustomColorLight':'cornerCustomColor'
   const otherKey=mode==='light'?'cornerColor':'cornerColorLight'
   let prefs=api.normalizePreferences({cornerColor:'#112233',cornerColorLight:'#aabbcc'})
   const other=prefs[otherKey]
   prefs=api.updatePreferenceValue(prefs,'cornerColorLink',mode)
   assert.equal(prefs.cornerColorSource,mode)
   prefs=api.updatePreferenceValue(prefs,customKey,'#654321')
   prefs=api.normalizePreferences(JSON.parse(JSON.stringify(prefs)))
   prefs=api.updatePreferenceValue(prefs,'cornerColorLink',false)
   assert.equal(prefs[colorKey],'#654321')
   assert.equal(prefs[customKey],'#654321')
   assert.equal(prefs[otherKey],other)
   assert.equal(Object.hasOwn(prefs,'cornerColorShared'),false)
 }
})
test('interim active shared palette migrates into the night source without losing its selected color', () => {
 const prefs=api.normalizePreferences({cornerColorLinked:true,cornerColorShared:'#123456',cornerCustomColorShared:'#abcdef',cornerColorLight:'#ffffff'})
 assert.equal(prefs.cornerColorSource,'dark')
 assert.equal(prefs.cornerColor,'#123456')
 assert.equal(prefs.cornerCustomColor,'#abcdef')
 assert.equal(prefs.cornerColorLight,'#ffffff')
 assert.deepEqual(api.normalizePreferences(prefs),prefs)
})

test('the workspace mode menu updates both legacy options together and preserves saved presets', () => {
  const initial = api.normalizePreferences({ workspaceOrganizer: false, workspacePresets: '[{"name":"专注","mode":"current"}]' })
  const change = (prefs, mode) => api.updatePreferenceValue(prefs, 'workspaceOrganizerMode', mode)
  const only = change(initial, 'presets')
  assert.deepEqual(only, { ...initial, workspaceOrganizer: true, workspacePresetsOnly: true })
  assert.deepEqual(change(only, 'off'), initial)
  assert.deepEqual(change(only, 'standard'), { ...initial, workspaceOrganizer: true })
  assert.deepEqual(change(only, 'invalid'), only)
  assert.deepEqual(change(api.DEFAULT_PREFERENCES, 'presets'), api.DEFAULT_PREFERENCES)
})
