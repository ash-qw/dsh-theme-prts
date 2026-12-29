import { isComposerMutation } from './rc7-adapter.js'

// Both conversation controls and the native jump button follow the host's
// virtualized DOM. A reparented button must be classified in its final scope.
export function createButtonMarkers({ document, window, root, markers, attributeFilter, mount }) {
  const owned = new Set()
  const pending = new Set()
  let operation, observer, unmount

  function collect(node) {
    if (node?.nodeType !== 1) return
    const button = node.closest('button')
    if (button) pending.add(button)
    if (node.childElementCount) {
      for (const nested of node.querySelectorAll('button')) pending.add(nested)
    }
  }

  function flush() {
    for (const button of pending) {
      const connected = button.isConnected && operation.contains(button)
      let marked = false
      for (const { attribute, classify } of markers) {
        const value = connected ? classify(button) : null
        if (value == null) {
          if (button.hasAttribute(attribute)) button.removeAttribute(attribute)
        } else {
          if (button.getAttribute(attribute) !== value) button.setAttribute(attribute, value)
          marked = true
        }
      }
      if (marked) owned.add(button)
      else owned.delete(button)
    }
    pending.clear()
  }

  function onMutations(records) {
    let removed = false
    for (const record of records) {
      if (record.type === 'attributes') collect(record.target)
      else {
        // A disclosure or title can be removed without adding a replacement.
        const button = record.target.closest?.('button')
        if (button) pending.add(button)
        for (const node of record.addedNodes) collect(node)
        if (removed || !record.removedNodes.length || !owned.size) continue
        // Local edits replace markup inside the same row. On row removal a
        // button may already have moved out of that subtree before delivery.
        const local = button || record.target.closest?.('[data-streaming], [data-prts-ai-surface]') || isComposerMutation(record)
        if (!local) {
          for (const node of record.removedNodes) {
            if (node.nodeType === 1) { removed = true; break }
          }
          continue
        }
        for (const node of record.removedNodes) {
          if (owned.has(node)) pending.add(node)
          if (!node.childElementCount) continue
          for (const button of node.querySelectorAll('button')) if (owned.has(button)) pending.add(button)
        }
      }
    }
    if (removed) {
      for (const button of owned) {
        if (!button.isConnected || !operation.contains(button)) pending.add(button)
      }
    }
    flush()
  }

  function dispose() {
    observer?.disconnect()
    observer = undefined
    unmount?.()
    unmount = undefined
    for (const button of owned) {
      for (const { attribute } of markers) button.removeAttribute(attribute)
    }
    owned.clear()
    pending.clear()
    operation = undefined
  }

  return {
    start() {
      const next = root ?? document?.querySelector('[data-prts-region="operation"]')
      if (next === operation && observer) return
      if (operation !== next) dispose()
      operation = next
      if (!operation) return
      if (!root) unmount ||= mount?.(operation)
      collect(operation)
      flush()
      if (!window?.MutationObserver) return
      observer = new window.MutationObserver(onMutations)
      observer.observe(operation, { subtree: true, childList: true, attributes: true, attributeFilter })
    },
    dispose,
  }
}
