import { JSDOM, VirtualConsole } from 'jsdom'

// An uncaught event handler exception is a test failure. JSDOM otherwise only
// logs it, allowing assertions about unrelated parts of the UI to pass.
export function createDom(markup, options) {
  const virtualConsole = new VirtualConsole().sendTo(console, { omitJSDOMErrors: true })
  virtualConsole.on('jsdomError', error => { throw error.detail ?? error })
  const dom = new JSDOM(markup, { pretendToBeVisual: true, virtualConsole, ...options })
  dom.window.HTMLCanvasElement.prototype.getContext = () => null
  return dom
}

// Advance one browser frame at a time. A nonzero read cost models work within
// a frame without making scheduler tests depend on the speed of the CI host.
export function manualFrames(window, readCost = 0) {
  const frames = new Map()
  let now = 0, id = 0
  Object.defineProperty(window.performance, 'now', { configurable: true, value: () => (now += readCost) })
  window.requestAnimationFrame = callback => { frames.set(++id, callback); return id }
  window.cancelAnimationFrame = handle => frames.delete(handle)
  function advance(ms = 16) {
    now += ms
    const timestamp = now
    for (const [handle, callback] of [...frames]) {
      if (frames.delete(handle)) callback(timestamp)
    }
  }
  return { frames, advance }
}

export function editorDom(t, markup) {
  const { window } = createDom(markup, { url: 'http://localhost/' })
  const cleanups = []
  t.after(() => {
    try { cleanups.reverse().forEach(fn => fn()) } finally { window.close() }
  })
  const { document } = window
  const dialog = window.HTMLDialogElement.prototype
  dialog.showModal = function() { this.open = true }
  dialog.close = function() { this.open = false; this.dispatchEvent(new window.Event('close')) }
  const key = (node, key, options) => node.dispatchEvent(new window.KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key, ...options,
  }))
  const pointer = (node, type, props) => {
    const event = new window.MouseEvent('pointer' + type, { bubbles: true, cancelable: true, ...props })
    Object.assign(event, { pointerId: props?.pointerId ?? 1, pointerType: props?.pointerType ?? 'mouse', isPrimary: true })
    return node.dispatchEvent(event)
  }
  return { window, document, key, pointer, onCleanup: fn => cleanups.push(fn), get: selector => document.querySelector(selector) }
}
