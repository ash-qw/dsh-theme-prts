import { createAssistantGlassAdapter } from './assistant-glass-adapter.js'
import { createComposerGlassAdapter } from './composer-glass-adapter.js'
import { createConversationControlAdapter } from './conversation-control-adapter.js'
import { createGoalAdapter } from './goal-adapter.js'
import { createMissionDispatchAdapter } from './mission-dispatch-adapter.js'
import { createToBottomAdapter } from './to-bottom-adapter.js'

// One occurrence per native sidebar tab, including /side and floating panes.
// Session ownership, draft state and navigation remain with the host.
export function createEmbeddedConversationAdapter({ document, window, emblemImage, translateGoal }) {
  const roots = new Map()
  let observer, preferences
  const selector = '[data-sidebar-chat]'

  function update(adapters) {
    if (preferences.conversationStyle === 'deck-chat') adapters.assistant.start({
      groupAvatars: preferences.bakerGroupAvatars, loading: preferences.bakerLoading,
    })
    else adapters.assistant.dispose()
  }

  function mount(root) {
    if (roots.has(root) || !root.isConnected || root.closest('[data-prts-region="operation"]')) return
    const options = { document, window, root, emblemImage }
    const adapters = {
      assistant: createAssistantGlassAdapter(options),
      composer: createComposerGlassAdapter(options),
      controls: createConversationControlAdapter(options),
      mission: createMissionDispatchAdapter(options),
      goal: createGoalAdapter({ ...options, translateGoal }),
      bottom: createToBottomAdapter(options),
    }
    roots.set(root, adapters)
    for (const [name, adapter] of Object.entries(adapters)) if (name !== 'assistant') adapter.start()
    update(adapters)
  }

  function collect(node) {
    if (node.nodeType !== 1 || !node.isConnected) return
    if (node.matches(selector)) mount(node)
    for (const root of node.querySelectorAll(selector)) mount(root)
  }

  function disposeRoot(root, adapters) {
    for (const adapter of Object.values(adapters)) adapter.dispose()
    roots.delete(root)
  }

  return {
    start(next) {
      preferences = next
      for (const adapters of roots.values()) update(adapters)
      if (observer || !document?.body || !window?.MutationObserver) return
      collect(document.body)
      observer = new window.MutationObserver(records => {
        for (const [root, adapters] of roots) if (!root.isConnected) disposeRoot(root, adapters)
        for (const record of records) {
          // Existing conversations have their own incremental observers. Do not
          // search restored histories or streamed Markdown for new sidebar tabs.
          if (record.target.closest?.('[data-sidebar-chat], [data-prts-region="operation"]')) continue
          for (const node of record.addedNodes) collect(node)
        }
      })
      observer.observe(document.body, { childList: true, subtree: true })
    },
    dispose() {
      observer?.disconnect()
      observer = undefined
      for (const [root, adapters] of roots) disposeRoot(root, adapters)
    },
  }
}
