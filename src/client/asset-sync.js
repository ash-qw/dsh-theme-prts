// EventSource reconnects automatically. Every new connection starts with all
// revisions, so a disconnect between the first GET and subscription is safe.
export function createAssetSync({ window, stores }) {
  if (!window.fetch) return { dispose() {} }
  let events, connected = false, disposed = false
  const entries = Object.entries(stores).map(([key, store]) => {
    let target = -1, running = false
    async function refresh() {
      if (disposed || running) return
      running = true
      try {
        // A GET started before a notification may return the previous version.
        // Coalesce a burst and allow at most one follow-up per announced version.
        let retried = -1
        do {
          await store.refresh()
          if (disposed || store.revision >= target || retried === target) break
          retried = target
        } while (true)
      } catch {
        // A later notification or window focus retries a failed read.
      } finally {
        running = false
      }
    }
    void refresh()
    return {
      notify(revisions) {
        const next = revisions[key]
        if (!Number.isSafeInteger(next) || next < 0) return
        target = Math.max(target, next)
        if (store.revision < target) void refresh()
      },
      focus() {
        if (!connected || store.revision < 0 || store.revision < target) void refresh()
      },
    }
  })
  function connect() {
    if (disposed || events || !window.EventSource) return
    try { events = new window.EventSource('/prts-theme-api/events') }
    catch { return }
    events.onmessage = event => {
      if (disposed) return
      let revisions
      try { revisions = JSON.parse(event.data) } catch { return }
      if (!revisions || typeof revisions !== 'object') return
      connected = true
      for (const entry of entries) entry.notify(revisions)
    }
    events.onerror = () => {
      connected = false
      // Permanent errors (e.g. an expired login) stop native reconnection.
      if (events?.readyState === 2) events = undefined
    }
  }
  function focus() {
    connect()
    for (const entry of entries) entry.focus()
  }
  connect()
  window.addEventListener('focus', focus)
  return {
    dispose() {
      disposed = true
      window.removeEventListener('focus', focus)
      events?.close()
    },
  }
}
