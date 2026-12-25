// PixiJS GlitchFilter's displacement texture and independent RGB sampling,
// expressed as native backdrop filters so the input stays live, even while
// scrolling. Each burst builds a few static maps. CSS selects them in steps.
const bounds = 'x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"'
const svg = content => 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 512" preserveAspectRatio="none" shape-rendering="crispEdges">' + content + '</svg>')
const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h-${w}Z`

// Each group is a broad slip with narrow, oppositely displaced scanlines
// along its trailing edge. Vary the width as well as the height on breakup.
function slices(kind) {
  const pick = n => Math.floor(Math.random() * n)
  const broken = kind === 'blocks'
  const faint = kind === 'shift'
  const count = broken ? 9 : faint ? 4 : 6
  let field = '<rect width="1024" height="512" fill="#808080"/>'
  const sign = pick(2) ? 1 : -1
  for (let i = 0; i < count; i++) {
    const direction = i % 2 ? -sign : sign
    const y = Math.floor((i + .09 + Math.random() * .63) * 480 / count) + 6
    const height = faint ? 3 + pick(6) : broken ? 6 + pick(20) : (i % 3 === 1 ? 26 : 5) + pick(18)
    const width = broken ? 205 + pick(620) : 1024
    const left = pick(1025 - width)
    const offset = direction * (55 + pick(68))
    function band(top, depth, shift) {
      field += `<path fill="rgb(${128 + Math.round(shift)},128,128)" d="${rect(left, top, width, depth)}"/>`
    }
    band(y, height, offset)
    band(y - 2 - pick(4), 1 + pick(2), -offset * .42)
    band(y + height, 2 + pick(5), -offset * .74)
    // A short, decaying oscillation as the following lines regain sync.
    for (let j = 0; j < 5; j++) {
      band(y + height + 6 + j * 2, 2, offset * Math.cos(j * 1.4) * .62 ** (j + 1))
    }
  }
  // The random middle bands can miss both edges of the transcript.
  // Give their rows a short, opposite slip on the strongest hit.
  if (kind === 'tear') {
    const slip = sign * (44 + pick(39))
    field += `<path fill="rgb(${128 + slip},128,128)" d="${rect(0, 5 + pick(4), 1024, 9)}"/>
      <path fill="rgb(${128 - slip},128,128)" d="${rect(0, 470 + pick(12), 1024, 15)}"/>`
  }
  return svg(field)
}

export function separate(sample) {
  return ['r', 'g', 'b'].map((channel, i) => `
    ${sample(i)}
    <feColorMatrix values="${i === 0 ? 1 : 0} 0 0 0 0  0 ${i === 1 ? 1 : 0} 0 0 0  0 0 ${i === 2 ? 1 : 0} 0 0  0 0 0 1 0" result="${channel}"/>`).join('') + `
    <feBlend in="r" in2="g" mode="screen"/>
    <feBlend in2="b" mode="screen"/>`
}

export function signalFilters(prefix) {
  let filters = ''
  for (const [kind, scale] of [['tear', .096], ['blocks', .068], ['shift', .028]]) {
    const map = slices(kind)
    const sample = i => `<feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale="${scale * [1.12, 1, .94][i]}"/>`
    filters += `<filter id="${prefix}-${kind}" ${bounds} primitiveUnits="objectBoundingBox">
      <feImage href="${map}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="field"/>
      ${kind === 'shift' ? sample(1) : separate(sample)}
    </filter>`
  }
  // The eye can lose colour registration independently of line sync.
  filters += `<filter id="${prefix}-fringe" ${bounds}>
    ${separate(i => `<feOffset in="SourceGraphic" dx="${2 - 2 * i}"/>`)}
  </filter>`
  return filters
}
