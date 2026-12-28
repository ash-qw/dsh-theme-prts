import { readWorkspacePresets } from './workspace-rules.js'
import { SPINE_COLOR_KEYS, SPINE_COLOR_DEFAULTS, SPINE_CUSTOM_COLOR_KEYS, SPINE_COLOR_PRESETS, spineCustomColorKey, spineColorValue } from './spine-colors.js'
import { CARD_HEIGHT_DEFAULTS, CARD_HEIGHT_SETTINGS, normalizeCardHeight } from './card-heights.js'

export const PRTS_STORAGE_KEY = 'dsh.ui.prts.v1'

export const PARTICLE_TRAVERSAL_SPEED_MIN = 0
export const PARTICLE_TRAVERSAL_SPEED_MAX = 2
export const PARTICLE_TRAVERSAL_SPEED_STEP = 0.25
export const PARTICLE_TRAVERSAL_SPEED_DEFAULT = 1
export const SESSION_FLOW_SPEED_MIN = 0.25
export const SESSION_FLOW_SPEED_MAX = 2
export const SESSION_FLOW_SPEED_STEP = 0.25
export const SESSION_FLOW_SPEED_DEFAULT = 1

export const SESSION_PIN_STYLES = Object.freeze({
  chixiao: '陈 · 赤霄',
  amiya: '阿米娅 · 于万千宇宙之中',
  skadi: '斯卡蒂 · 深海',
  lappland: '拉普兰德 · 幼狼的牙齿',
  lapluma: '羽毛笔 · 镰刀',
  native: '原生图钉',
})

export const SESSION_EFFECT_STYLES = Object.freeze({
  flow: '会话流线',
  electric: '电弧脉冲',
  resonance: '声振粒子',
})

export const SESSION_FLOW_PALETTES = Object.freeze({
  triad: Object.freeze({ back: '#f7ddeb', core: '#65ddb0', front: '#6eb7f3' }),
  rhodes: Object.freeze({ back: '#b9edf4', core: '#5ccddb', front: '#5a9ee6' }),
  amber: Object.freeze({ back: '#ffe6a3', core: '#f0c800', front: '#ee8f42' }),
  alert: Object.freeze({ back: '#ffc0b8', core: '#ee625a', front: '#db5b8c' }),
})

// Keep the stored preset IDs compatible with existing profiles and theme exports.
export const SAND_PALETTES = Object.freeze({
  royal: { label: '宝蓝色', color: '#4169e1' },
  white: { label: '白色', color: '#ffffff' },
  black: { label: '黑色', color: '#000000' },
  violet: { label: '蓝色', color: '#3b82f6' },
  rhodes: { label: '绿色', color: '#22c55e' },
  amber: { label: '黄色', color: '#facc15' },
  alert: { label: '红色', color: '#ef4444' },
})
const SAND_PALETTE_IDS = new Set([...Object.keys(SAND_PALETTES), 'custom'])

export function applySandColors(root, preferences) {
  for (const mode of ['dark', 'light']) {
    const property = '--prts-sand-color-' + mode
    if (!preferences) {
      root.style.removeProperty(property)
      continue
    }
    const source = preferences.sessionSandColorLinked ? preferences.sessionSandColorSource : mode
    const suffix = source === 'light' ? 'Light' : ''
    const palette = preferences['sessionSandPalette' + suffix]
    const color = palette === 'custom' ? preferences['sessionSandCustomColor' + suffix] : SAND_PALETTES[palette].color
    if (root.style.getPropertyValue(property) !== color) root.style.setProperty(property, color)
  }
}

export const DEFAULT_PREFERENCES = Object.freeze({
  version: 12,
  enabled: false,
  preset: 'standard-tactical',
  texture: 'full',
  glass: 'standard',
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
  cornerColorLinked: false,
  cornerColorSource: 'dark',
  cornerColor: '#f0c800',
  cornerCustomColor: '#f0c800',
  cornerColorLight: '#f0c800',
  cornerCustomColorLight: '#f0c800',
  ...SPINE_COLOR_DEFAULTS,
  ...CARD_HEIGHT_DEFAULTS,
  conversationParticleDensity: 'sparse',
  heroParticleDensity: 'light',
  particleTraversalSpeed: PARTICLE_TRAVERSAL_SPEED_DEFAULT,
  particlePattern: 'orthogonal',
  railDefaultHidden: false,
  workspaceOrganizer: true,
  workspacePresets: '[]',
  workspacePresetsOnly: false,
  sessionPreview: true,
  aiToolsEnabled: true,
  previewOngoing: true,
  previewTools: true,
  previewWarning: true,
  previewDone: true,
  previewFollowOngoing: true,
  previewFollowWarning: false,
  previewDoubleClick: true,
  previewReplyLimit: 5,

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
  sessionFlowColorBack: SESSION_FLOW_PALETTES.triad.back,
  sessionFlowColorCore: SESSION_FLOW_PALETTES.triad.core,
  sessionFlowColorFront: SESSION_FLOW_PALETTES.triad.front,
  sessionFlowCustomColorBack: SESSION_FLOW_PALETTES.triad.back,
  sessionFlowCustomColorCore: SESSION_FLOW_PALETTES.triad.core,
  sessionFlowCustomColorFront: SESSION_FLOW_PALETTES.triad.front,
  sessionFlowSpeed: SESSION_FLOW_SPEED_DEFAULT,
  conversationStyle: 'native',
  bakerGroupAvatars: true,
  bakerLoading: false,
  conversationEmblem: true,
})

export const VISUAL_PRESETS = Object.freeze({
  'standard-tactical': Object.freeze({
    texture: 'full',
    glass: 'standard',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
    particlePattern: 'orthogonal',
  }),
  'clear-glass': Object.freeze({
    texture: 'restrained',
    glass: 'clear',
    motion: 'system',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
    particlePattern: 'orthogonal',
  }),
  'quiet-reading': Object.freeze({
    texture: 'restrained',
    glass: 'soft',
    motion: 'reduced',
    conversationParticleDensity: 'sparse',
    heroParticleDensity: 'light',
    particlePattern: 'orthogonal',
  }),
})


export const PARTICLE_DETAIL_LEVELS = Object.freeze({
  compact: Object.freeze({ conversationParticleDensity: 'sparse', heroParticleDensity: 'light' }),
  standard: Object.freeze({ conversationParticleDensity: 'light', heroParticleDensity: 'standard' }),
  precise: Object.freeze({ conversationParticleDensity: 'dense', heroParticleDensity: 'ultra' }),
})
export const SIGNAL_KEYS = Object.freeze(['permissionSignal', 'permissionSignalLight', 'signalMode', 'signalCooldown', 'signalFrequency', 'signalMeanMinutes'])

export const PREFERENCE_GROUPS = Object.freeze({
  background: Object.freeze(['texture', 'backgroundMode', 'backgroundDim', 'heroContrast', 'sidebarOpacity', 'rightSidebarOpacity', 'railOpacity', 'bakerOpacity', 'classicUserOpacity', 'sidebarBlur', 'rightSidebarBlur', 'railBlur', 'bakerBlur', 'classicUserBlur']),
  particles: Object.freeze(['conversationParticleDensity', 'heroParticleDensity', 'particleTraversalSpeed']),
  material: Object.freeze(['glass', 'composerGlass']),
  accessibility: Object.freeze(['motion', 'bootAnimation', ...SIGNAL_KEYS, 'cursor', 'cornerColorLinked', 'cornerColorSource', 'cornerColor', 'cornerCustomColor', 'cornerColorLight', 'cornerCustomColorLight']),
  aiTools: Object.freeze(['aiToolsEnabled']),
  navigation: Object.freeze(['sessionPinStyle', 'railDefaultHidden', 'workspaceOrganizer', 'workspacePresets', 'workspacePresetsOnly', 'sessionPreview', 'previewOngoing', 'previewTools', 'previewWarning', 'previewDone', 'previewDoubleClick', 'previewFollowOngoing', 'previewFollowWarning', 'previewReplyLimit', ...Object.keys(SPINE_COLOR_DEFAULTS), ...Object.keys(CARD_HEIGHT_DEFAULTS)]),
  conversation: Object.freeze(['sessionFlow', 'sessionFlowStyle', 'sessionPlayback', 'sessionGlow', 'sessionFlowPalette', 'sessionSandPalette', 'sessionSandCustomColor', 'sessionSandPaletteLight', 'sessionSandCustomColorLight', 'sessionSandColorLinked', 'sessionSandColorSource', 'sessionFlowColorBack', 'sessionFlowColorCore', 'sessionFlowColorFront', 'sessionFlowCustomColorBack', 'sessionFlowCustomColorCore', 'sessionFlowCustomColorFront', 'sessionFlowSpeed', 'conversationStyle', 'bakerGroupAvatars', 'bakerLoading', 'conversationEmblem']),
})

const TEXTURES = new Set(['off', 'restrained', 'full'])
const GLASS_STRENGTHS = new Set(['off', 'soft', 'standard', 'clear'])
export const SIGNAL_COOLDOWNS = Object.freeze([0, 1, 5, 10, 15, 30, 60])
export const SIGNAL_MEANS = Object.freeze([[0, '关闭'], [60, '稀有'], [30, '偶尔'], [15, '频繁']])
const SIGNAL_MODES = new Set(['off', 'full', 'all'])
const MOTIONS = new Set(['system', 'on', 'reduced'])
const PARTICLE_DENSITIES = new Set(['sparse', 'light', 'standard', 'dense', 'ultra'])
const PRESETS = new Set([...Object.keys(VISUAL_PRESETS), 'custom'])
const CONVERSATION_STYLES = new Set(['native', 'deck-chat'])
const SESSION_PIN_STYLE_IDS = new Set(Object.keys(SESSION_PIN_STYLES))
const SESSION_PLAYBACK_MODES = new Set(['auto', 'eco', 'full'])
const SESSION_EFFECT_STYLE_IDS = new Set(Object.keys(SESSION_EFFECT_STYLES))
const SESSION_FLOW_PALETTE_IDS = new Set([...Object.keys(SESSION_FLOW_PALETTES), 'custom'])
const SESSION_FLOW_COLOR_KEYS = new Set(['sessionFlowColorBack', 'sessionFlowColorCore', 'sessionFlowColorFront'])
export const CUSTOM_COLOR_MEMORY_KEYS = Object.freeze(['sessionSandCustomColor', ...SPINE_CUSTOM_COLOR_KEYS, ...[...SESSION_FLOW_COLOR_KEYS].map(key => key.replace('sessionFlowColor', 'sessionFlowCustomColor'))])
const PRESET_LINKED_KEYS = new Set(Object.keys(VISUAL_PRESETS['standard-tactical']))


function matchedVisualPreset(value) {
  for (const [preset, settings] of Object.entries(VISUAL_PRESETS)) {
    if ([...PRESET_LINKED_KEYS].every(key => value[key] === settings[key])) return preset
  }
  return 'custom'
}

export function resolveParticleDetail(value) {
  const normalized = normalizePreferences(value)
  const exact = Object.entries(PARTICLE_DETAIL_LEVELS).find(([, settings]) => (
    normalized.conversationParticleDensity === settings.conversationParticleDensity
    && normalized.heroParticleDensity === settings.heroParticleDensity
  ))
  if (exact) return exact[0]
  const rank = { sparse: 0, light: 1, standard: 2, dense: 3, ultra: 4 }
  const score = ((rank[normalized.conversationParticleDensity] ?? 0) + (rank[normalized.heroParticleDensity] ?? 1)) / 2
  return score < 1.5 ? 'compact' : score < 3 ? 'standard' : 'precise'
}
function booleanOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function enumOr(value, allowed, fallback) {
  return allowed.has(value) ? value : fallback
}

function colorOr(value, fallback) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : fallback
}

function materialBlurOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(32, Math.max(0, Math.round(value)))
    : fallback
}

function particleTraversalSpeedOr(value, fallback) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  const clamped = Math.min(PARTICLE_TRAVERSAL_SPEED_MAX, Math.max(PARTICLE_TRAVERSAL_SPEED_MIN, numeric))
  return Math.round(clamped / PARTICLE_TRAVERSAL_SPEED_STEP) * PARTICLE_TRAVERSAL_SPEED_STEP
}

function sessionFlowSpeedOr(value, fallback) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  const clamped = Math.min(SESSION_FLOW_SPEED_MAX, Math.max(SESSION_FLOW_SPEED_MIN, numeric))
  return Math.round(clamped / SESSION_FLOW_SPEED_STEP) * SESSION_FLOW_SPEED_STEP
}

function normalizeGlass(input) {
  if (input.glassEnabled === false || input.glass === 'off') return 'off'
  if (input.glass === 'liquid') return 'clear'
  return enumOr(input.glass, GLASS_STRENGTHS, DEFAULT_PREFERENCES.glass)
}

function legacyParticleDensities(input) {
  const source = input.particleDensities !== null
    && typeof input.particleDensities === 'object'
    && !Array.isArray(input.particleDensities)
    ? input.particleDensities
    : null
  const selected = source?.[input.particlePattern]
  return {
    conversation: input.conversationParticleDensity ?? selected?.conversation,
    hero: input.heroParticleDensity ?? selected?.hero,
  }
}

export function normalizePreferences(value) {
  const input = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const migratedPreset = input.version === 1 && !Object.hasOwn(input, 'preset')
    ? 'custom'
    : input.preset
  const particlePreset = VISUAL_PRESETS[input.preset] ?? DEFAULT_PREFERENCES
  const legacyDensities = legacyParticleDensities(input)
  const sessionFlowPalette = enumOr(input.sessionFlowPalette, SESSION_FLOW_PALETTE_IDS, DEFAULT_PREFERENCES.sessionFlowPalette)
  const paletteColors = SESSION_FLOW_PALETTES[sessionFlowPalette]
  const customColors = {
    back: colorOr(input.sessionFlowColorBack, DEFAULT_PREFERENCES.sessionFlowColorBack),
    core: colorOr(input.sessionFlowColorCore, DEFAULT_PREFERENCES.sessionFlowColorCore),
    front: colorOr(input.sessionFlowColorFront, DEFAULT_PREFERENCES.sessionFlowColorFront),
  }
  const sessionFlowColors = paletteColors ?? customColors
  const spineColors = Object.fromEntries([...SPINE_COLOR_KEYS].map(key => [key, colorOr(input[key], key.endsWith('Light') && input[key] == null ? colorOr(input[key.slice(0, -5)], 'auto') : 'auto')]))
  const rememberedFlowColors = Object.fromEntries([...SESSION_FLOW_COLOR_KEYS].map(key => {
    const customKey = key.replace('sessionFlowColor', 'sessionFlowCustomColor')
    return [customKey, sessionFlowPalette === 'custom' ? customColors[key.slice(16).toLowerCase()] : colorOr(input[customKey], customColors[key.slice(16).toLowerCase()])]
  }))
  // Earlier particle settings shared the flow palette. Keep its central hue when splitting them.
  const legacySand = input.sessionFlowStyle === 'resonance' && input.sessionSandPalette == null
  const legacySandPalette = legacySand && sessionFlowPalette !== 'triad' ? sessionFlowPalette : DEFAULT_PREFERENCES.sessionSandPalette
  const sandPaletteLight = enumOr(input.sessionSandPaletteLight, SAND_PALETTE_IDS, DEFAULT_PREFERENCES.sessionSandPaletteLight)
  // A saved day palette can predate an explicit link setting. Keep that palette visible.
  const sandLinkedDefault = sandPaletteLight === DEFAULT_PREFERENCES.sessionSandPaletteLight && DEFAULT_PREFERENCES.sessionSandColorLinked
  const workspacePresets = readWorkspacePresets(input.workspacePresets)
  const normalized = {
    version: 12,
    enabled: booleanOr(input.enabled, DEFAULT_PREFERENCES.enabled),
    preset: enumOr(migratedPreset, PRESETS, DEFAULT_PREFERENCES.preset),
    texture: enumOr(input.texture, TEXTURES, DEFAULT_PREFERENCES.texture),
    glass: normalizeGlass(input),
    motion: input.motion === 'full' ? 'system' : enumOr(input.motion, MOTIONS, DEFAULT_PREFERENCES.motion),
    permissionSignal: booleanOr(input.permissionSignal, DEFAULT_PREFERENCES.permissionSignal),
    permissionSignalLight: booleanOr(input.permissionSignalLight, DEFAULT_PREFERENCES.permissionSignalLight),
    signalMode: enumOr(input.signalMode, SIGNAL_MODES, DEFAULT_PREFERENCES.signalMode),
    signalFrequency: Number.isInteger(input.signalFrequency) && input.signalFrequency >= 1 && input.signalFrequency <= 100
      ? input.signalFrequency : DEFAULT_PREFERENCES.signalFrequency,
    signalMeanMinutes: SIGNAL_MEANS.some(([minutes]) => minutes === input.signalMeanMinutes)
      ? input.signalMeanMinutes : DEFAULT_PREFERENCES.signalMeanMinutes,
    signalCooldown: SIGNAL_COOLDOWNS.includes(input.signalCooldown) ? input.signalCooldown : DEFAULT_PREFERENCES.signalCooldown,
    bakerLoading: input.bakerLoading === true,
    backgroundMode: ['off', 'split', 'full'].includes(input.backgroundMode) ? input.backgroundMode : 'off',
    sidebarOpacity: typeof input.sidebarOpacity === 'number' && Number.isFinite(input.sidebarOpacity) ? Math.min(1, Math.max(0, input.sidebarOpacity)) : .06,
    rightSidebarOpacity: typeof input.rightSidebarOpacity === 'number' && Number.isFinite(input.rightSidebarOpacity) ? Math.min(1, Math.max(0, input.rightSidebarOpacity)) : typeof input.sidebarOpacity === 'number' && Number.isFinite(input.sidebarOpacity) ? Math.min(1, Math.max(0, input.sidebarOpacity)) : .06,
    railOpacity: typeof input.railOpacity === 'number' && Number.isFinite(input.railOpacity) ? Math.min(1, Math.max(0, input.railOpacity)) : .3,
    bakerOpacity: typeof input.bakerOpacity === 'number' && Number.isFinite(input.bakerOpacity) ? Math.min(1, Math.max(0, input.bakerOpacity)) : .5,
    classicUserOpacity: typeof input.classicUserOpacity === 'number' && Number.isFinite(input.classicUserOpacity) ? Math.min(1, Math.max(0, input.classicUserOpacity)) : .5,
    sidebarBlur: materialBlurOr(input.sidebarBlur, DEFAULT_PREFERENCES.sidebarBlur),
    rightSidebarBlur: materialBlurOr(input.rightSidebarBlur, materialBlurOr(input.sidebarBlur, DEFAULT_PREFERENCES.sidebarBlur)),
    railBlur: materialBlurOr(input.railBlur, DEFAULT_PREFERENCES.railBlur),
    bakerBlur: materialBlurOr(input.bakerBlur, DEFAULT_PREFERENCES.bakerBlur),
    classicUserBlur: materialBlurOr(input.classicUserBlur, DEFAULT_PREFERENCES.classicUserBlur),
    heroContrast: booleanOr(input.heroContrast, DEFAULT_PREFERENCES.heroContrast),
    backgroundDim: typeof input.backgroundDim === 'number' && Number.isFinite(input.backgroundDim) ? Math.min(.9, Math.max(0, input.backgroundDim)) : .45,
    composerGlass: booleanOr(input.composerGlass, DEFAULT_PREFERENCES.composerGlass),
    bootAnimation: booleanOr(input.bootAnimation, DEFAULT_PREFERENCES.bootAnimation),
    cornerColorLinked: booleanOr(input.cornerColorLinked, false),
    cornerColorSource: input.cornerColorSource === 'light' ? 'light' : 'dark',
    cornerCustomColor: colorOr(input.cornerCustomColor, DEFAULT_PREFERENCES.cornerCustomColor),
    cornerColor: colorOr(input.cornerColor, DEFAULT_PREFERENCES.cornerColor),
    cornerColorLight: colorOr(input.cornerColorLight, colorOr(input.cornerColor, DEFAULT_PREFERENCES.cornerColor)),
    cornerCustomColorLight: colorOr(input.cornerCustomColorLight, colorOr(input.cornerCustomColor, DEFAULT_PREFERENCES.cornerCustomColor)),
    ...spineColors,
    ...Object.fromEntries([...SPINE_COLOR_KEYS].map(key => [spineCustomColorKey(key), colorOr(input[spineCustomColorKey(key)], spineColorValue(spineColors, key.replace(/Light$/, ''), key.endsWith('Light') ? 'light' : 'dark'))])),
    spineColorLinked: booleanOr(input.spineColorLinked, false),
    spineColorSource: input.spineColorSource === 'light' ? 'light' : 'dark',
    cardHeightMode: input.cardHeightMode === 'custom' ? 'custom' : 'auto',
    ...Object.fromEntries(CARD_HEIGHT_SETTINGS.map(([key]) => [key, normalizeCardHeight(key, input[key])])),
    cursor: input.cursor === 'system' ? 'system' : DEFAULT_PREFERENCES.cursor,
    conversationParticleDensity: enumOr(legacyDensities.conversation, PARTICLE_DENSITIES, particlePreset.conversationParticleDensity),
    heroParticleDensity: enumOr(legacyDensities.hero, PARTICLE_DENSITIES, particlePreset.heroParticleDensity),
    particleTraversalSpeed: particleTraversalSpeedOr(
      input.particleTraversalSpeed,
      DEFAULT_PREFERENCES.particleTraversalSpeed,
    ),
    particlePattern: 'orthogonal',
    railDefaultHidden: booleanOr(input.railDefaultHidden, DEFAULT_PREFERENCES.railDefaultHidden),
    sessionFlow: booleanOr(input.sessionFlow, DEFAULT_PREFERENCES.sessionFlow),
    sessionPinStyle: enumOr(input.sessionPinStyle, SESSION_PIN_STYLE_IDS, DEFAULT_PREFERENCES.sessionPinStyle),
    sessionPlayback: enumOr(input.sessionPlayback, SESSION_PLAYBACK_MODES, DEFAULT_PREFERENCES.sessionPlayback),
    sessionFlowStyle: enumOr(input.sessionFlowStyle, SESSION_EFFECT_STYLE_IDS, DEFAULT_PREFERENCES.sessionFlowStyle),
    sessionGlow: booleanOr(input.sessionGlow, DEFAULT_PREFERENCES.sessionGlow),
    sessionFlowPalette,
    sessionSandPaletteLight: sandPaletteLight,
    sessionSandCustomColorLight: colorOr(input.sessionSandCustomColorLight, DEFAULT_PREFERENCES.sessionSandCustomColorLight),
    sessionSandColorLinked: booleanOr(input.sessionSandColorLinked, sandLinkedDefault),
    sessionSandColorSource: input.sessionSandColorSource === 'light' ? 'light' : 'dark',
    sessionSandPalette: enumOr(input.sessionSandPalette, SAND_PALETTE_IDS, legacySandPalette),
    sessionSandCustomColor: colorOr(input.sessionSandCustomColor, legacySand && sessionFlowPalette === 'custom' ? customColors.core : DEFAULT_PREFERENCES.sessionSandCustomColor),
    ...rememberedFlowColors,
    sessionFlowColorBack: sessionFlowColors.back,
    sessionFlowColorCore: sessionFlowColors.core,
    sessionFlowColorFront: sessionFlowColors.front,
    sessionFlowSpeed: sessionFlowSpeedOr(input.sessionFlowSpeed, DEFAULT_PREFERENCES.sessionFlowSpeed),
    workspaceOrganizer: booleanOr(input.workspaceOrganizer, DEFAULT_PREFERENCES.workspaceOrganizer),
    workspacePresets: JSON.stringify(workspacePresets),
    workspacePresetsOnly: workspacePresets.length > 0 && input.workspacePresetsOnly === true,
    sessionPreview: booleanOr(input.sessionPreview, DEFAULT_PREFERENCES.sessionPreview),
    aiToolsEnabled: booleanOr(input.aiToolsEnabled, DEFAULT_PREFERENCES.aiToolsEnabled),
    previewOngoing: booleanOr(input.previewOngoing, DEFAULT_PREFERENCES.previewOngoing),
    previewTools: booleanOr(input.previewTools, DEFAULT_PREFERENCES.previewTools),
    previewWarning: booleanOr(input.previewWarning, DEFAULT_PREFERENCES.previewWarning),
    previewDone: booleanOr(input.previewDone, DEFAULT_PREFERENCES.previewDone),
    previewReplyLimit: [0, 5, 10, '0', '5', '10'].includes(input.previewReplyLimit) ? Number(input.previewReplyLimit) : 5,
    previewFollowOngoing: booleanOr(input.previewFollowOngoing, booleanOr(input.previewFollowState, true)),
    previewFollowWarning: booleanOr(input.previewFollowWarning, booleanOr(input.previewFollowState, false)),
    previewDoubleClick: booleanOr(input.previewDoubleClick, DEFAULT_PREFERENCES.previewDoubleClick),
    conversationEmblem: booleanOr(input.conversationEmblem, DEFAULT_PREFERENCES.conversationEmblem),
    bakerGroupAvatars: booleanOr(input.bakerGroupAvatars, DEFAULT_PREFERENCES.bakerGroupAvatars),
    conversationStyle: enumOr(input.conversationStyle, CONVERSATION_STYLES, DEFAULT_PREFERENCES.conversationStyle),
  }
  // Preserve the active color from the interim shared-palette format on upgrade.
  if (input.cornerColorSource == null && input.cornerColorLinked === true) {
    normalized.cornerColor = colorOr(input.cornerColorShared, normalized.cornerColor)
    normalized.cornerCustomColor = colorOr(input.cornerCustomColorShared, normalized.cornerCustomColor)
  }
  normalized.preset = matchedVisualPreset(normalized)
  return normalized
}

export function applyVisualPreset(value, preset) {
  const current = normalizePreferences(value)
  const settings = VISUAL_PRESETS[preset]
  if (!settings) return { ...current, preset: 'custom' }
  return normalizePreferences({
    ...current,
    ...settings,
  })
}


export function applyParticleDetail(value, level) {
  const current = normalizePreferences(value)
  const settings = PARTICLE_DETAIL_LEVELS[level]
  return settings ? normalizePreferences({ ...current, ...settings }) : current
}
export function updatePreferenceValue(value, key, nextValue) {
  if (key === 'preset') return applyVisualPreset(value, nextValue)
  if (key === 'particleDetail') return applyParticleDetail(value, nextValue)
  const current = normalizePreferences(value)
  // Expose one menu while keeping the original booleans in host settings and theme files.
  if (key === 'workspaceOrganizerMode') {
    if (!['off', 'standard', 'presets'].includes(nextValue)) return current
    return normalizePreferences({ ...current, workspaceOrganizer: nextValue !== 'off', workspacePresetsOnly: nextValue === 'presets' })
  }
  if (key === 'permissionSignalLevel') {
    return { ...current, permissionSignal: nextValue !== 'off', permissionSignalLight: nextValue === 'light' }
  }
  if (key === 'sessionSandColorLink') {
    const linked = nextValue === 'light' || nextValue === 'dark'
    return normalizePreferences({ ...current, sessionSandColorLinked: linked,
      sessionSandColorSource: linked ? nextValue : current.sessionSandColorSource })
  }
  if (key === 'sessionSandCustomColor' || key === 'sessionSandCustomColorLight') {
    return normalizePreferences({ ...current, [key.replace('CustomColor', 'Palette')]: 'custom', [key]: colorOr(nextValue, current[key]) })
  }
  if (key === 'spineColorsReset') return normalizePreferences({ ...current, ...SPINE_COLOR_DEFAULTS })
  if (key === 'spineColorLink') {
    const enabled = nextValue === 'light' || nextValue === 'dark'
    return normalizePreferences({ ...current, spineColorLinked: enabled,
      ...(enabled ? { spineColorSource: nextValue } : {}) })
  }
  if (SPINE_CUSTOM_COLOR_KEYS.has(key)) {
    const color = colorOr(nextValue, current[key])
    return normalizePreferences({ ...current, [key]: color, [key.replace('SpineCustomColor', 'SpineColor')]: color })
  }
  if (SPINE_COLOR_KEYS.has(key)) {
    const color = nextValue === 'auto' ? 'auto' : colorOr(nextValue, current[key])
    const custom = color !== 'auto' && !SPINE_COLOR_PRESETS.some(([, preset]) => preset === color)
    return normalizePreferences({ ...current, [key]: color, ...(custom ? { [spineCustomColorKey(key)]: color } : {}) })
  }
  if (key === 'cornerColorLink') {
    const enabled = nextValue === 'light' || nextValue === 'dark'
    return normalizePreferences({ ...current, cornerColorLinked: enabled,
      ...(enabled ? { cornerColorSource: nextValue } : {}) })
  }
  if (['cornerColor', 'cornerColorLight', 'cornerCustomColor', 'cornerCustomColorLight'].includes(key)) {
    const color = colorOr(nextValue, current[key])
    const custom = key.startsWith('cornerCustom')
    const colorKey = custom ? key.replace('cornerCustomColor', 'cornerColor') : key
    return normalizePreferences({ ...current, [colorKey]: color, ...(custom ? { [key]: color } : {}) })
  }
  if (key === 'sessionPlayback') {
    if (nextValue === 'off') return { ...current, sessionFlow: false }
    if (SESSION_PLAYBACK_MODES.has(nextValue)) return { ...current, sessionFlow: true, sessionPlayback: nextValue }
    return current
  }
  if (key === 'sessionFlowPalette') {
    const palette = enumOr(nextValue, SESSION_FLOW_PALETTE_IDS, current.sessionFlowPalette)
    const colors = SESSION_FLOW_PALETTES[palette]
    return normalizePreferences({
      ...current,
      sessionFlowPalette: palette,
      ...(palette === 'custom' ? Object.fromEntries([...SESSION_FLOW_COLOR_KEYS].map(key => [key, current[key.replace('sessionFlowColor', 'sessionFlowCustomColor')]])) : {}),
      ...(colors ? {
        sessionFlowColorBack: colors.back,
        sessionFlowColorCore: colors.core,
        sessionFlowColorFront: colors.front,
      } : {}),
    })
  }
  if (SESSION_FLOW_COLOR_KEYS.has(key)) {
    return normalizePreferences({
      ...current,
      sessionFlowPalette: 'custom',
      [key]: colorOr(nextValue, current[key]),
    })
  }
  if (key === 'conversationParticleDensity' || key === 'heroParticleDensity') {
    const density = enumOr(nextValue, PARTICLE_DENSITIES, current[key])
    return normalizePreferences({ ...current, [key]: density })
  }
  return normalizePreferences({ ...current, [key]: nextValue })
}

export function resetPreferenceGroup(value, group) {
  const current = normalizePreferences(value)
  const keys = PREFERENCE_GROUPS[group]
  if (!keys) return current
  const reset = { ...current }
  for (const key of keys) reset[key] = DEFAULT_PREFERENCES[key]
  return normalizePreferences(reset)
}

export function loadPreferences(storage) {
  try {
    const raw = storage?.getItem(PRTS_STORAGE_KEY)
    if (raw === null || raw === undefined) return { ...DEFAULT_PREFERENCES }
    const parsed = JSON.parse(raw)
    if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(parsed?.version)) return { ...DEFAULT_PREFERENCES }
    return normalizePreferences(parsed)
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function persistPreferences(storage, value) {
  const normalized = normalizePreferences(value)
  let persisted = false
  try {
    if (typeof storage?.setItem === 'function') {
      storage.setItem(PRTS_STORAGE_KEY, JSON.stringify(normalized))
      persisted = true
    }
  } catch {
    // Private browsing or storage policy can make persistence unavailable.
  }
  return { preferences: normalized, persisted }
}

export function savePreferences(storage, value) {
  return persistPreferences(storage, value).preferences
}

export function isSafeMode(search = '') {
  try {
    return new URLSearchParams(search).get('prts-safe') === '1'
  } catch {
    return false
  }
}
