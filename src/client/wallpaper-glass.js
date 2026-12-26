import { backgroundPlacement } from '../shared/background-region.js'

const FRAME = '[data-prts-region="frame"]'
const MAIN = '[data-conversation-variant="main"] [data-conversation-scroll]'
const GLASS = 'data-prts-wallpaper-glass'
const IMAGE = '--prts-wallpaper-glass'
const SETTLE = 300
const MAX_PIXELS = 2_100_000

// Only the wallpaper and its wash are static. Keep the tint, tail mask and
// content on the original bubble. Limit temporary surfaces on large displays.
async function renderWallpaper(window, document, frame, options, current) {
  const { url, full, region, blur, shade } = options
  const image = new window.Image()
  image.src = url
  await image.decode()
  if (!current()) return

  const width = window.innerWidth, height = window.innerHeight
  const rect = full ? { left: 0, top: 0, width, height } : frame.getBoundingClientRect()
  if (!width || !height || !rect.width || !rect.height) return
  const p = backgroundPlacement(image.naturalWidth, image.naturalHeight, rect.width, rect.height, region)
  // At 8px blur, a half-size texture keeps four samples per blur radius
  // while cutting the pixel count of both canvases and the result by 75%.
  const scale = Math.min(1, Math.max(.5, 4 / blur), Math.sqrt(MAX_PIXELS / (width * height)), 4096 / Math.max(width, height))
  const w = Math.round(width * scale), h = Math.round(height * scale)
  const pad = Math.ceil(blur * scale * 3)
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height })
  const source = canvas(w + 2 * pad, h + 2 * pad)
  const output = canvas(w, h)
  try {
    const ctx = source.getContext('2d'), result = output.getContext('2d')
    if (!ctx || !result || !('filter' in result)) return
    ctx.fillStyle = window.getComputedStyle(document.documentElement).getPropertyValue('--prts-canvas').trim()
    ctx.fillRect(0, 0, source.width, source.height)
    ctx.drawImage(image, pad + Math.round(rect.left + p.x) * scale, pad + Math.round(rect.top + p.y) * scale,
      Math.round(p.width) * scale, Math.round(p.height) * scale)
    ctx.globalAlpha = shade
    ctx.fillRect(0, 0, source.width, source.height)
    result.filter = `blur(${blur * scale}px) saturate(1.08)`
    result.drawImage(source, -pad, -pad)
    return await new Promise(resolve => output.toBlob(resolve))
  } finally {
    source.width = output.width = 0
  }
}

export function createWallpaperGlass({ window, document, backgroundImageUrl }) {
  const root = document.documentElement
  let enabled = false, state = {}, frame, scroll
  let key, options, pending, resume, cached
  const resize = window.ResizeObserver && new window.ResizeObserver(invalidate)
  const settings = new window.MutationObserver(sync)
  const host = new window.MutationObserver(onChanges)

  function show() {
    if (!scroll || resume !== undefined) return
    if (cached) scroll.toggleAttribute(GLASS, true)
    else if (!pending && frame && options) {
      const job = {}
      pending = job
      job.timer = window.setTimeout(() => prepare(job), SETTLE)
    }
  }

  // DSH also restores the tail on session switches and late layout updates.
  // Wheel input or leaving the bottom starts a normal live-glass scroll burst.
  function moving(event) {
    if (resume === undefined) {
      if (event.type === 'scroll' && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2
        && scroll.querySelector('[data-chat-following-tail]')) return
      scroll.removeAttribute(GLASS)
    }
    window.clearTimeout(resume)
    resume = window.setTimeout(() => {
      resume = undefined
      show()
    }, SETTLE)
  }

  function detach() {
    window.clearTimeout(resume)
    resume = undefined
    scroll?.removeEventListener('scroll', moving)
    scroll?.removeEventListener('wheel', moving)
    scroll?.removeAttribute(GLASS)
    scroll?.style.removeProperty(IMAGE)
    scroll = undefined
  }

  function bind() {
    const nextFrame = document.querySelector(FRAME)
    const next = nextFrame?.querySelector(MAIN)
    if (scroll !== next) {
      detach()
      scroll = next
      if (scroll) {
        scroll.addEventListener('scroll', moving, { passive: true })
        scroll.addEventListener('wheel', moving, { passive: true })
        if (cached) scroll.style.setProperty(IMAGE, `url("${cached}")`)
      }
    }
    if (frame !== nextFrame) {
      resize.disconnect()
      frame = nextFrame
      if (frame) resize.observe(frame)
      invalidate()
    }
    show()
  }

  function onChanges(records) {
    if ((frame && !frame.isConnected) || (scroll && !scroll.isConnected)) return bind()
    for (const { attributeName, addedNodes } of records) {
      if (attributeName) return bind()
      if (scroll) continue
      for (const node of addedNodes) {
        if (node.nodeType === 1 && (node.matches(MAIN) || node.querySelector(MAIN))) return bind()
      }
    }
  }

  function invalidate() {
    window.clearTimeout(pending?.timer)
    pending = undefined
    scroll?.removeAttribute(GLASS)
    scroll?.style.removeProperty(IMAGE)
    if (cached) window.URL.revokeObjectURL(cached)
    cached = undefined
    show()
  }

  async function prepare(job) {
    if (!scroll || resume !== undefined) {
      pending = undefined
      return
    }
    const current = () => pending === job
    let url
    try {
      const blob = await renderWallpaper(window, document, frame, options, current)
      if (!blob || !current()) return
      url = window.URL.createObjectURL(blob)
      const decoded = new window.Image()
      decoded.src = url
      await decoded.decode()
      if (!current()) return
      cached = url
      scroll?.style.setProperty(IMAGE, `url("${url}")`)
      show()
    } catch {
      // A failed decode, blocked blob or unavailable canvas keeps live glass.
    } finally {
      if (current()) pending = undefined
      if (url && cached !== url) window.URL.revokeObjectURL(url)
    }
  }

  function sync() {
    const { prtsBackgroundMode: mode, prtsScheme, prtsMotion, prtsSessionFlow, prtsConversationStyle } = root.dataset
    const full = mode === 'full'
    const entry = full ? state.full : mode === 'split' ? state.conversation : null
    const url = backgroundImageUrl(entry)
    const blur = parseFloat(root.style.getPropertyValue('--prts-baker-blur'))
    const shade = parseFloat(root.style.getPropertyValue('--prts-background-shade')) / 100
    const active = enabled && url && root.hasAttribute('data-dsh-prts') && prtsConversationStyle === 'deck-chat'
      && prtsMotion !== 'reduced' && prtsSessionFlow === 'on' && blur > 0 && Number.isFinite(shade)
    const next = active ? { url, full, region: entry.region, blur, shade, prtsScheme } : undefined
    const signature = JSON.stringify(next)
    if (signature === key) return
    key = signature
    options = next
    invalidate()
    if (active && !frame) {
      host.observe(document.body || root, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['data-prts-region', 'data-conversation-variant', 'data-conversation-scroll'] })
      window.addEventListener('resize', invalidate)
      bind()
    } else if (!active) {
      host.disconnect()
      resize.disconnect()
      window.removeEventListener('resize', invalidate)
      detach()
      frame = undefined
    }
  }

  function setEnabled(value) {
    if (!resize || !window.URL?.createObjectURL || value === enabled
      || !window.CanvasRenderingContext2D || !('filter' in window.CanvasRenderingContext2D.prototype)) return
    enabled = value
    if (enabled) settings.observe(root, { attributes: true, attributeFilter: [
      'style', 'data-dsh-prts', 'data-prts-background-mode', 'data-prts-scheme', 'data-prts-motion',
      'data-prts-session-flow', 'data-prts-conversation-style',
    ] })
    else settings.disconnect()
    sync()
  }
  return {
    update(value) { state = value; if (enabled) sync() },
    setEnabled,
    dispose() { setEnabled(false) },
  }
}
