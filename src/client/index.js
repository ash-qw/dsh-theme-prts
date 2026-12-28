import { createAssetSync } from './asset-sync.js'
import { createEmbeddedConversationAdapter } from './embedded-conversation-adapter.js'
import { applySpineColors, SPINE_COLOR_KEYS } from './spine-colors.js'
import { applyCardHeights, CARD_HEIGHT_SETTINGS } from './card-heights.js'
import { createThemeTransfer } from './theme-transfer.js'
import { createBackgroundStore } from './custom-background.js'
import { createNativePreferences } from './native-preferences.js'
import { createComposerGlassSurface } from './composer-glass-surface.js'
import { createAvatarStore } from './custom-avatar.js'
import { registerEmblemToolPreview } from './emblem-tool-preview.js'
import { createCustomEmblemStore } from './custom-emblem.js'
import { DEFAULT_PREFERENCES, SIGNAL_KEYS, applySandColors, isSafeMode, resetPreferenceGroup, updatePreferenceValue } from './preferences.js'
import { createHostGeometryAdapter } from './host-geometry-adapter.js'
import { createComposerGlassAdapter } from './composer-glass-adapter.js'
import { createAssistantGlassAdapter } from './assistant-glass-adapter.js'
import { createRc7Adapter } from './rc7-adapter.js'
import { createHarnessStatusSource, EMPTY_STATUS, projectHarnessStatus } from './status-projection.js'
import { createPrtsUiStore } from './ui-store.js'
import { createSettingsPage } from './settings-page.js'
import { createPrtsStartupSequence, findNativeHarnessLoader } from './startup-sequence.js'
import { createOperationsShell } from './operations-shell-v2.js'
import { createThemeController } from './theme-controller-v2.js'
import { createParticleFieldAdapter } from './particle-field-adapter.js'
import { createConversationControlAdapter } from './conversation-control-adapter.js'
import { createConversationLayout } from './conversation-layout.js'
import { createConversationSignal } from './conversation-signal.js'
import { createGoalAdapter } from './goal-adapter.js'
import { createMissionDispatchAdapter } from './mission-dispatch-adapter.js'
import { createLayoutStabilityDiagnostics } from './layout-stability-diagnostics.js'
import { createSidebarControlAdapter } from './sidebar-control-adapter.js'
import { createFloatingGlassAdapter } from './floating-glass-adapter.js'

export const inject = ['slots', 'theme']

const PARTICLE_KEYS = new Set([
  'texture', 'motion', 'heroParticleDensity', 'conversationParticleDensity', 'particleTraversalSpeed',
  'conversationStyle', 'conversationEmblem', 'backgroundMode', 'heroContrast',
])
const ASSISTANT_KEYS = new Set(['conversationStyle', 'bakerGroupAvatars', 'bakerLoading'])
const NON_CSS_KEYS = new Set([
  ...SIGNAL_KEYS, 'aiToolsEnabled', 'bootAnimation', 'railDefaultHidden', 'composerGlass', 'conversationEmblem',
  'heroParticleDensity', 'conversationParticleDensity', 'particleTraversalSpeed', 'heroContrast',
])
const isSidebarKey = key => key === 'workspaceOrganizer' || key === 'workspacePresets' || key === 'workspacePresetsOnly' || key === 'sessionPreview' || key.startsWith('preview')


function contextService(ctx, name) {
  try {
    const service = ctx?.[name]
    if (service !== undefined && service !== null) return service
  } catch {}
  try {
    return ctx?.get?.(name)
  } catch {
    return undefined
  }
}

export function applyPrtsPlugin(ctx, environment) {
  const {
    document,
    window,
    React,
    defineStore,
    cssText = '',
    workbenchCssRange,
    sessionPreviewCss,
    assets = {},
    version = 'development',
    startupTimings,
  } = environment
  const hostVersion = window?.__DSH_BOOT__?.release?.version
  const hasSettingsSection = /^0\.[34]\.0-rc\./.test(hostVersion)
  // Cordis changed the separator for associated services in DSH 0.4.
  const sessionStatusKey = hostVersion?.startsWith('0.3.') ? 'uiSession.sessionStatus' : 'uiSession:sessionStatus'
  const composerSurface = createComposerGlassSurface({ document, window })
  const safeMode = isSafeMode(window?.location?.search ?? '')
  const stopEmblemPreview = safeMode ? null : registerEmblemToolPreview(ctx, React)
  const storage = window?.localStorage
  const themeService = contextService(ctx, 'theme')
  const composerGlass = createComposerGlassAdapter({ document, window })
  const assistantGlass = createAssistantGlassAdapter({
    document,
    window,
    avatarImage: assets.prtsEmblem,
  })
  const particleField = createParticleFieldAdapter({
    document,
    window,
    emblems: assets.emblems,
    emblemMasks: assets.emblemMasks,
    heroEmblemMask: assets.heroEmblemMask,
    onStateChange(next) {
      status = { ...status, particle: next }
      sync()
    },
  })
  let backgroundStore, avatarStore, customEmblemStore, assetSync

  function startAssets() {
    if (assetSync) return
    backgroundStore = createBackgroundStore({ window, document })
    avatarStore = createAvatarStore({ window, document })
    customEmblemStore = createCustomEmblemStore({
      window, emblems: assets.emblems,
      preview: entry => particleField.previewEmblem(entry),
      onChange: value => particleField.setCustomEmblemConfiguration(value),
    })
    backgroundStore.subscribe(state => {
      if (state.revision >= 0) particleField.update(preferences)
    })
    assetSync = createAssetSync({
      window, stores: { backgrounds: backgroundStore, avatars: avatarStore, emblems: customEmblemStore },
    })
  }

  function stopAssets() {
    assetSync?.dispose()
    customEmblemStore?.dispose()
    avatarStore?.dispose()
    backgroundStore?.dispose()
    assetSync = customEmblemStore = avatarStore = backgroundStore = undefined
  }

  const startup = createPrtsStartupSequence({
    document,
    window,
    prtsEmblem: assets.prtsEmblem,
    rhodesEmblem: assets.emblem,
    timings: startupTimings,
    onActiveChange(active) {
      particleField.setStartupActive(active)
    },
    onReady() {
      particleField.setStartupActive(false)
    },
  })
  const theme = createThemeController({
    document,
    window,
    cssText,
    workbenchCssRange,
    sessionPreviewCss,
    service: themeService,
    cursorAssets: assets.cursor,
    onSchemeChange() { particleField.repaintScheme() },
    onTransitionStateChange(active) {
      particleField.setSchemeTransitionActive(active)
    },
  })
  const conversationControls = createConversationControlAdapter({ document, window })
  const conversationLayout = createConversationLayout({ document, window, getSessions: () => contextService(ctx, 'sessions') })
  const missionDispatch = createMissionDispatchAdapter({ document, window, emblemImage: assets.settingsEmblem })
  const translateGoal = contextService(ctx, 'locale')?.bind?.('goal')
  const goal = createGoalAdapter({ document, window, translateGoal })
  const embeddedConversations = createEmbeddedConversationAdapter({ document, window, emblemImage: assets.settingsEmblem, translateGoal })
  const layoutDiagnostics = createLayoutStabilityDiagnostics({ document, window })
  const getSessionStatus = () => hasSettingsSection
    ? contextService(ctx, sessionStatusKey)
    : contextService(ctx, 'uiSession')?.sessionStatus
  const signal = createConversationSignal({
    document, window, getSessionStatus, getSessions: () => contextService(ctx, 'sessions'),
    signalCss: environment.signalCss,
  })
  const sidebarControls = createSidebarControlAdapter({
    document,
    window,
    getContextMenus: () => contextService(ctx, 'contextMenus'),
    getSessionStatus,
    getUiWorkspace: () => contextService(ctx, 'uiWorkspace'),
    getSessions: () => contextService(ctx, 'sessions'),
    getWorkspaces: () => contextService(ctx, 'workspaces'),
    // Both supported RC lines expose the shared viewing store on the workspace slot.
    getWorkspaceView() {
      const handle = ctx.slots.entries?.('sidebar.workspaces')?.[0]?.store
      const view = handle?.create?.()
      return typeof view?.actions?.setGroupExpanded === 'function' ? view : undefined
    },
    getUiConversation: () => contextService(ctx, 'uiConversation'),
    onPreviewVisibilityChange: theme.setSessionPreviewOpen,
  })
  const floatingGlass = createFloatingGlassAdapter({ document, window, emblemImage: assets.settingsEmblem })
  const adapter = createRc7Adapter({ document })
  const hostGeometry = createHostGeometryAdapter({ document, window })
  const connection = contextService(ctx, 'connection')
  let themeTransfer
  let operations
  let mountObserver
  let mountFrame
  let startupReadyObserver
  let startupSettleFrame
  let preferences
  let settingsPersistence = { phase: 'idle', revision: 0 }
  let status = connection ? projectHarnessStatus({ connection }) : EMPTY_STATUS
  const bindings = new Set()
  let revision = 0
  const stopThemeSync = typeof ctx.on === 'function'
    ? ctx.on('theme/change', value => value == null ? theme.refresh() : theme.sync(value))
    : undefined
  let mountWarningIssued = false

  const sync = () => {
    revision += 1
    for (const actions of bindings) actions.sync({ ...preferences }, { ...status, settingsPersistence }, revision)
  }

  const cancelMountFrame = () => {
    if (mountFrame === undefined) return
    if (window?.cancelAnimationFrame) window.cancelAnimationFrame(mountFrame)
    else window?.clearTimeout?.(mountFrame)
    mountFrame = undefined
  }

  const stopMountWatch = () => {
    mountObserver?.disconnect()
    mountObserver = undefined
    cancelMountFrame()
  }

  const stopStartupReadyWatch = () => {
    startupReadyObserver?.disconnect()
    startupReadyObserver = undefined
    if (startupSettleFrame === undefined) return
    if (window?.cancelAnimationFrame) window.cancelAnimationFrame(startupSettleFrame)
    else window?.clearTimeout?.(startupSettleFrame)
    startupSettleFrame = undefined
  }

  const disposeOperations = () => {
    operations?.dispose()
    operations = undefined
  }

  const scheduleMountCheck = () => {
    if (mountFrame !== undefined) return
    const run = () => {
      mountFrame = undefined
      if (!preferences.enabled || safeMode || operations) return
      applyVisualState()
    }
    mountFrame = window?.requestAnimationFrame?.(run)
    if (mountFrame === undefined) mountFrame = window?.setTimeout?.(run, 16)
  }

  const watchMount = () => {
    if (mountObserver || !window?.MutationObserver || !document?.body) return
    mountObserver = new window.MutationObserver(scheduleMountCheck)
    mountObserver.observe(document.body, { childList: true, subtree: true })
  }

  function disposeAdapters() {
    disposeOperations()
    composerGlass.dispose()
    assistantGlass.dispose()
    embeddedConversations.dispose()
    conversationControls.dispose()
    conversationLayout.dispose()
    signal.dispose()
    missionDispatch.dispose()
    goal.dispose()
    layoutDiagnostics.dispose()
    sidebarControls.dispose()
    composerSurface.dispose()
    floatingGlass.dispose()
  }

  const disposeVisualState = () => {
    particleField.update({ ...preferences, enabled: false })
    startup.stop({ restoreFocus: false })
    stopStartupReadyWatch()
    stopMountWatch()
    mountWarningIssued = false
    disposeAdapters()
    stopAssets()
    theme.apply({ ...preferences, enabled: false })
  }

  function updateConversationStyle() {
    if (preferences.conversationStyle === 'deck-chat') {
      assistantGlass.start({ groupAvatars: preferences.bakerGroupAvatars, loading: preferences.bakerLoading })
    } else assistantGlass.dispose()
    embeddedConversations.start(preferences)
  }

  function updateComposerSurface() {
    if (preferences.composerGlass || preferences.backgroundMode !== 'off') composerSurface.start()
    else composerSurface.dispose()
  }

  const applyVisualState = ({ themeAlreadyApplied = false } = {}) => {
    if (safeMode || !preferences.enabled) {
      disposeVisualState()
      return
    }
    if (operations && !operations.isMounted()) disposeAdapters()
    startAssets()
    backgroundStore.setEnabled(preferences.backgroundMode !== 'off')
    if (!themeAlreadyApplied) theme.apply(preferences)
    operations ||= createOperationsShell({
      document, window, assets, adapter, hostGeometry, customEmblemStore, avatarStore, backgroundStore,
      panelInfo: contextService(ctx, 'layout')?.panelInfo,
      onWorkbenchVisibilityChange: theme.setWorkbenchOpen,
      themeTransfer: themeTransfer ||= createThemeTransfer({ window, getPreferences: () => nativePreferences.value,
        savePreferences: (value, revision) => nativePreferences.replace(value, revision),
        onAssetConfiguration(kind, value) {
          const stores = { avatars: avatarStore, backgrounds: backgroundStore, emblems: customEmblemStore }
          stores[kind]?.applySnapshot(value)
        },
        checkWritable: () => nativePreferences.checkWritable(), checkExport: () => nativePreferences.checkReadable(), themeVersion: version }),
      onSchemeToggle(next, interaction) {
        return theme.setTheme(next, { ...interaction, animate: true })
      },
      onSchemeDragStart(next, interaction) {
        return theme.beginThemeTransition(next, interaction)
      },
      onThemeDisable() {
        persistAndApply(updatePreferenceValue(nativePreferences.value, 'enabled', false))
      },
      onPreferenceChange(key, value) {
        persistAndApply(updatePreferenceValue(nativePreferences.value, key, value))
      },
      onPreferencePreview(key, value) {
        if (CARD_HEIGHT_SETTINGS.some(([name]) => name === key)) {
          applyCardHeights(document.documentElement, { ...preferences, [key]: value })
          return
        }
        if (SPINE_COLOR_KEYS.has(key)) {
          applySpineColors(document.documentElement, { ...preferences, [key]: value })
          return
        }
        if (key === 'sessionSandCustomColor' || key === 'sessionSandCustomColorLight') {
          applySandColors(document.documentElement, value == null ? preferences : updatePreferenceValue(preferences, key, value))
          return
        }
        if (key === 'cornerColor' || key === 'cornerColorLight') {
          const properties = preferences.cornerColorLinked ? ['--prts-corner-color-light', '--prts-corner-color-dark'] : [key === 'cornerColorLight' ? '--prts-corner-color-light' : '--prts-corner-color-dark']
          for (const property of properties) document.documentElement.style.setProperty(property, String(value))
          return
        }
        if (key === 'particleTraversalSpeed') {
          particleField.update(updatePreferenceValue(preferences, key, value))
          return
        }
        if (key === 'sessionFlowSpeed') {
          const preview = updatePreferenceValue(preferences, key, value)
          document.documentElement.dataset.prtsSessionFlowSpeed = String(preview.sessionFlowSpeed)
          return
        }
        const sessionFlowColorProperties = {
          sessionFlowColorBack: '--prts-session-flow-back',
          sessionFlowColorCore: '--prts-session-flow-core',
          sessionFlowColorFront: '--prts-session-flow-front',
        }
        if (sessionFlowColorProperties[key]) {
          document.documentElement.dataset.prtsSessionFlowPalette = 'custom'
          document.documentElement.style.setProperty(sessionFlowColorProperties[key], String(value))
        }
      },
      onVisualReset() {
        persistAndApply({
          ...DEFAULT_PREFERENCES,
          enabled: nativePreferences.value.enabled,
          bootAnimation: nativePreferences.value.bootAnimation,
        })
      },
      onRetrySave() {
        retryPersistence()
      },
    })
    if (!operations.update(preferences, status, settingsPersistence)) {
      if (!mountWarningIssued) {
        window?.console?.warn?.(
          '[dsh-theme-prts] operations shell mount deferred; base theme remains active',
        )
        mountWarningIssued = true
      }
      disposeOperations()
      watchMount()
    } else {
      mountWarningIssued = false
      stopMountWatch()
    }
    particleField.update(preferences)
    composerGlass.start()
    updateConversationStyle()
    conversationControls.start()
    conversationLayout.start()
    signal.update(preferences)
    missionDispatch.start()
    goal.start()
    layoutDiagnostics.start()
    sidebarControls.start(preferences)
    updateComposerSurface()
    floatingGlass.start()
  }

  function applyVisualPreferences(next) {
    const changed = Object.keys(next).filter(key => preferences[key] !== next[key])
    const play = !safeMode && !preferences.enabled && next.enabled && next.bootAnimation
    // Preserve the reference on a persistence-only notification. This also keeps
    // draft controls intact while the host acknowledges an earlier change.
    if (changed.length) preferences = next
    if (changed.includes('enabled') || (operations && !operations.isMounted())) {
      if (play) particleField.setStartupActive(true)
      applyVisualState()
      if (play && !startup.play()) particleField.setStartupActive(false)
      return
    }
    if (safeMode || !preferences.enabled) return
    if (changed.some(key => !NON_CSS_KEYS.has(key) && !isSidebarKey(key))) theme.apply(preferences)
    if (changed.includes('backgroundMode')) backgroundStore?.setEnabled(preferences.backgroundMode !== 'off')
    // A pending native loader or incomplete host layout will mount with the latest values.
    if (!operations) return
    operations.update(preferences, status, settingsPersistence)
    if (changed.some(key => PARTICLE_KEYS.has(key))) particleField.update(preferences)
    if (changed.some(key => ASSISTANT_KEYS.has(key))) updateConversationStyle()
    if (changed.some(key => key === 'motion' || SIGNAL_KEYS.includes(key))) signal.update(preferences)
    if (changed.some(isSidebarKey)) sidebarControls.start(preferences)
    if (changed.includes('composerGlass') || changed.includes('backgroundMode')) updateComposerSurface()
  }

  let initialized = false
  const nativePreferences = createNativePreferences({
    storage,
    onChange(next, persistence) {
      settingsPersistence = persistence
      if (!initialized) return
      applyVisualPreferences(next)
      sync()
    },
  })
  // A synchronous host snapshot takes precedence over stale cached permissions
  // before any visual adapter or asset subscription is started.
  const bindNativePreferences = settingsCtx => {
    const forms = contextService(settingsCtx, 'configForms')
    if (forms) settingsCtx.effect(() => nativePreferences.bind(forms.get('theme-prts')))
  }
  if (typeof ctx.inject === 'function') ctx.inject(['configForms'], bindNativePreferences)
  else bindNativePreferences(ctx)
  preferences = nativePreferences.value
  initialized = true
  const persistAndApply = next => nativePreferences.update(next)
  const retryPersistence = () => nativePreferences.retry()
  const statusSource = createHarnessStatusSource({
    connection,
    onChange(next) {
      status = next
      operations?.update(preferences, status, settingsPersistence)
      sync()
    },
  })

  const nativeLoader = !safeMode && preferences.enabled && preferences.bootAnimation
    ? findNativeHarnessLoader(document)
    : null
  if (nativeLoader?.isConnected) {
    theme.apply(preferences)
    let visualStatePending = true
    let visualStateSettled = false
    let settleFrames = 0
    const requestSettleFrame = callback => window?.requestAnimationFrame?.(callback)
      ?? window?.setTimeout?.(callback, 16)
    const ensureVisualState = () => {
      if (nativeLoader.isConnected) return false
      if (visualStatePending) {
        visualStatePending = false
        applyVisualState({ themeAlreadyApplied: true })
        const settle = () => {
          startupSettleFrame = undefined
          const particleCanvas = document.querySelector('[data-prts-particle-layer]')
          const particleReady = !particleCanvas || particleCanvas.hasAttribute('data-prts-particle-ready')
          settleFrames = particleReady ? settleFrames + 1 : 0
          if (settleFrames >= 2) {
            visualStateSettled = true
            startupReadyObserver?.disconnect()
            startupReadyObserver = undefined
            return
          }
          startupSettleFrame = requestSettleFrame(settle)
        }
        startupSettleFrame = requestSettleFrame(settle)
      }
      return visualStateSettled
    }
    if (window?.MutationObserver && document?.body) {
      startupReadyObserver = new window.MutationObserver(ensureVisualState)
      startupReadyObserver.observe(document.body, { childList: true, subtree: true })
    }
    const takeoverStarted = startup.play({
      waitForReady: true,
      readyWhen: ensureVisualState,
    })
    if (!takeoverStarted) {
      stopStartupReadyWatch()
      applyVisualState({ themeAlreadyApplied: true })
    }
  } else {
    applyVisualState()
  }
  ctx.effect(() => () => {
    if (typeof stopEmblemPreview === 'function') stopEmblemPreview()
    nativePreferences.dispose()
    statusSource.dispose()
    particleField.dispose()
    startup.dispose({ restoreFocus: false })
    stopStartupReadyWatch()
    stopMountWatch()
    disposeAdapters()
    stopAssets()
    if (typeof stopThemeSync === 'function') stopThemeSync()
    theme.dispose()
    bindings.clear()
  }, 'dsh-theme-prts: visual cleanup')

  const initialStoreState = { preferences, status: { ...status, settingsPersistence }, revision }
  const settingsStore = createPrtsUiStore(defineStore, initialStoreState)
  const PrtsSettingsPage = createSettingsPage(React, {
    emblem: assets.emblem,
    version,
    safeMode,
  })
  const injectActions = actions => {
    bindings.add(actions)
    sync()
    return {
      retryPersistence,
      updatePreference(key, value) {
        persistAndApply(updatePreferenceValue(nativePreferences.value, key, value))
      },
      resetPreferenceGroup(group) {
        persistAndApply(resetPreferenceGroup(nativePreferences.value, group))
      },
      resetPreferences() {
        persistAndApply({
          ...DEFAULT_PREFERENCES,
          enabled: nativePreferences.value.enabled,
          bootAnimation: nativePreferences.value.bootAnimation,
        })
      },
    }
  }

  const settingsSlot = hasSettingsSection ? 'settings.section' : 'settings.plugins.tab'
  ctx.slots.inject(settingsSlot, () => ctx.slots.register({
    name: settingsSlot,
    id: 'prts-appearance',
    order: 20,
    label: () => 'P.R.T.S.',
    store: settingsStore,
    inject: injectActions,
  }, PrtsSettingsPage))
}

export function createPrtsModule(loadHostModule, environment) {
  return {
    inject,
    assets: Object.freeze(environment.assets),
    cssText: environment.cssText + ' ' + environment.sessionPreviewCss,
    applyPrtsPlugin: (ctx, options) => applyPrtsPlugin(ctx, { signalCss: environment.signalCss, ...options }),
    apply(ctx) {
      const React = loadHostModule('react')
      const { defineStore } = loadHostModule('@deepseek-ai/dsh-client-store')
      applyPrtsPlugin(ctx, { ...environment, document, window, React, defineStore })
    },
  }
}
