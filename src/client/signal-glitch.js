// PixiJS GlitchFilter's displacement texture and independent RGB sampling,
// expressed as native backdrop filters so the input stays live, even while
// scrolling. Each burst builds a few static maps. CSS selects them in steps.
const bounds = 'x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"'
const svg = content => 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 512" preserveAspectRatio="none" shape-rendering="crispEdges">' + content + '</svg>')
const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h-${w}Z`

// Each group is a broad slip with narrow, oppositely displaced scanlines
// along its trailing edge. Vary the width as well as the height on breakup.
function slices(kind, paint, rows) {
  const pick = n => Math.floor(Math.random() * n)
  const broken = kind === 'blocks'
  const faint = kind === 'shift'
  const count = broken ? 9 : faint ? 4 : 6
  let field = '<rect width="1024" height="512" fill="#808080"/>'
  let cyan = '', pink = '', staticLines = ''
  const sign = pick(2) ? 1 : -1
  function band(left, width, top, depth, shift) {
    field += `<path fill="rgb(${128 + Math.round(shift)},128,128)" d="${rect(left, top, width, depth)}"/>`
    rows?.push([top, top + depth])
  }
  for (let i = 0; i < count; i++) {
    const direction = i % 2 ? -sign : sign
    const y = Math.floor((i + .09 + Math.random() * .63) * 480 / count) + 6
    const height = faint ? 3 + pick(6) : broken ? 6 + pick(20) : (i % 3 === 1 ? 26 : 5) + pick(18)
    const width = broken ? 205 + pick(620) : 1024
    const left = pick(1025 - width)
    const offset = direction * (55 + pick(68))
    band(left, width, y, height, offset)
    band(left, width, y - 2 - pick(4), 1 + pick(2), -offset * .42)
    band(left, width, y + height, 2 + pick(5), -offset * .74)
    // A short, decaying oscillation as the following lines regain sync.
    for (let j = 0; j < 5; j++) {
      band(left, width, y + height + 6 + j * 2, 2, offset * Math.cos(j * 1.4) * .62 ** (j + 1))
    }
    if (!paint) continue
    // Signal noise remains visible over an empty transcript. Align each
    // packet with a real tear, leaving most of the displaced image exposed.
    const x = left + pick(width - 170)
    const edge = y + height
    const hot = i % 3 === 1
    const span = Math.min(width, hot ? 130 + pick(175) : 32 + pick(85))
    const track = left + pick(width - span + 1)
    cyan += rect(track, edge, span, hot ? 3 : 1)
    pink += rect(x + direction * 14, edge - 2, 18 + pick(75), 2)
    staticLines += rect(left, edge + 3, Math.floor(width * (.26 + Math.random() * .74)), 1)
    for (let j = 0; j < (hot ? 46 : 12); j++) {
      const line = rect(x + pick(230) - 45, edge + pick(hot ? 23 : 9) - 5, 1 + pick(36), 1)
      if (j % 7 === 0) pink += line
      else if (j % 5 === 0) cyan += line
      else staticLines += line
    }
  }
  // The random middle bands can miss both the title bar and the composer.
  // Give their rows a short, opposite slip on the strongest hit.
  if (kind === 'tear') {
    const slip = sign * (44 + pick(39))
    band(0, 1024, 5 + pick(4), 9, slip)
    band(0, 1024, 470 + pick(12), 15, -slip)
  }
  const noise = paint && svg(`<path fill="#29c9ef" opacity=".66" d="${cyan}"/>
    <path fill="#f54c78" opacity=".7" d="${pink}"/>
    <path fill="#60b0cf" opacity=".43" d="${staticLines}"/>`)
  return { map: svg(field), noise }
}

export function separate(sample) {
  return ['r', 'g', 'b'].map((channel, i) => `
    ${sample(i)}
    <feColorMatrix values="${i === 0 ? 1 : 0} 0 0 0 0  0 ${i === 1 ? 1 : 0} 0 0 0  0 0 ${i === 2 ? 1 : 0} 0 0  0 0 0 1 0" result="${channel}"/>`).join('') + `
    <feBlend in="r" in2="g" mode="screen"/>
    <feBlend in2="b" mode="screen"/>`
}

// Merge neighbouring scanlines so a tear and its trailing oscillations
// share a single backdrop sample. Coordinates are in the 512-row map.
function mergeRows(rows) {
  const ranges = []
  for (const [top, bottom] of rows.sort((a, b) => a[0] - b[0])) {
    if (top >= 512 || bottom <= 0) continue
    const last = ranges.at(-1)
    if (last && top <= last[1] + 6) last[1] = Math.min(512, Math.max(last[1], bottom))
    else ranges.push([Math.max(0, top), Math.min(512, bottom)])
  }
  return ranges
}

export function signalFilters(prefix, { layer, light, relayBands } = {}) {
  let filters = ''
  for (const [kind, scale] of [['tear', .096], ['blocks', .068], ['shift', .028]]) {
    if (light && kind !== 'shift') continue
    const rows = relayBands && []
    const { map, noise } = slices(kind, !!layer, rows)
    if (rows) relayBands.push({ kind, id: prefix + '-' + kind, ranges: mergeRows(rows) })
    if (layer) {
      layer.style.setProperty('--prts-burst-' + kind, 'url(#' + prefix + '-' + kind + ')')
      layer.style.setProperty('--prts-noise-' + kind, 'url("' + noise + '")')
    }
    // Unit coordinates bind the texture to the sampled rectangle, including
    // narrow eye strips and the full viewport.
    const sample = i => `<feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale="${scale * [1.12, 1, .94][i]}"/>`
    filters += `<filter id="${prefix}-${kind}" ${bounds} primitiveUnits="objectBoundingBox">
      <feImage href="${map}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="field"/>
      ${kind === 'shift' ? sample(1) : separate(sample)}
    </filter>`
  }
  // The eye can lose colour registration independently of line sync.
  if (!layer) filters += `<filter id="${prefix}-fringe" ${bounds}>
    ${separate(i => `<feOffset in="SourceGraphic" dx="${2 - 2 * i}"/>`)}
  </filter>`
  return filters
}

// Only the two relay cuts use these smaller surfaces. Retain the original
// maps for the full-screen effects at the beginning and end of the gaze.
export function prepareRelayBands(layer, eye, bands) {
  const wrapper = layer.ownerDocument.createElement('div')
  wrapper.setAttribute('data-prts-relay-bands', '')
  layer.append(wrapper)
  const strips = []
  for (const { kind, id, ranges } of bands) {
    const source = eye.querySelector('#' + id)
    for (const [start, end] of ranges) {
      const filter = source.cloneNode(true)
      filter.id = id + '-' + start
      source.parentNode.append(filter)
      const strip = layer.ownerDocument.createElement('div')
      wrapper.append(strip)
      strips.push({ strip, kind, start, end, filter: 'url(#' + filter.id + ')', image: filter.querySelector('feImage') })
    }
  }
  // Use one stepped timeline per strip. Starting two delayed animations
  // per strip forces a burst of layer setup right as the feeds switch.
  function play() {
    const phases = { shift: [0, .28, .48], tear: [.28, .65, .66], blocks: [.65, 1, .35] }
    // Eight seconds keeps the normalized offsets aligned with the
    // browser's seconds clock at both step boundaries, including 6.1s.
    const duration = 8000
    const clear = ms => ({ offset: ms / duration, backdropFilter: 'none', easing: 'step-end' })
    for (const { strip, kind, filter } of strips) {
      const [start, end, opacity] = phases[kind]
      // Each transparent strip has just one strength. Switching off its
      // backdrop already clears it, so opacity needs no separate animation.
      strip.style.opacity = opacity
      const frames = [clear(0)]
      for (const time of [5360, 6100]) {
        frames.push({ offset: (time + start * 190) / duration, backdropFilter: filter, easing: 'step-end' })
        frames.push(clear(time + end * 190))
      }
      // Sample only 5–7s. Keeping the original normalized clock avoids
      // rounding the 6100ms step to the following display frame.
      strip.animate([...frames, clear(duration)], {
        duration, delay: 5000, iterationStart: 5000 / duration, iterations: 2000 / duration,
      })
    }
  }
  let previous, density
  function resize() {
    const height = wrapper.clientHeight
    const ratio = layer.ownerDocument.defaultView.devicePixelRatio || 1
    if (!height || (height === previous && ratio === density)) return
    previous = height
    density = ratio
    // Snap each edge to whole CSS and device pixels (e.g. 4px at 125%).
    // Keep adjacent samples disjoint even in a very short transcript.
    let step = 1
    while (step < 16 && Math.abs(step * ratio - Math.round(step * ratio)) > .0001) step++
    let lastKind, lastBottom
    for (const { strip, kind, start, end, image } of strips) {
      const top = Math.max(kind === lastKind ? lastBottom : 0, Math.floor((start * height / 512 - 1) / step) * step)
      const bottom = Math.min(height, Math.ceil((end * height / 512 + 1) / step) * step)
      lastKind = kind
      lastBottom = bottom
      const span = bottom - top
      strip.hidden = !span
      if (!span) continue
      // Keep the map and the transparent iris in transcript coordinates.
      strip.style.top = top + 'px'
      strip.style.height = span + 'px'
      strip.style.maskSize = '100% ' + height + 'px'
      strip.style.maskPosition = '0 ' + -top + 'px'
      image.setAttribute('y', -top / span)
      image.setAttribute('height', height / span)
    }
  }
  return { play, resize }
}
