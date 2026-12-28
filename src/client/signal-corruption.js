import { separate } from './signal-glitch.js'

// Rasterize only the damaged rows. The viewBox keeps the original drawing
// coordinates, and feImage places the small stencil back over those rows.
function stencilArea(x, y, width, height) {
  return {
    region: `x="${x}" y="${y}" width="${width}" height="${height}"`,
    viewport: `width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}"`,
  }
}

function stencil(cuts, opacity, rule, area = stencilArea(0, 0, 640, 300)) {
  const image = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${area.viewport} shape-rendering="crispEdges"><path fill-rule="${rule}" fill-opacity="${opacity}" d="${cuts}"/></svg>`)
  return `<feImage ${area.region} href="data:image/svg+xml,${image}" result="cuts"/>`
}

// Work in the eye's 640 × 300 drawing space. Only lift ink that exists in
// the current pose, so the same stencil follows a blink or a moving lash.
function edgeFilter(id, cuts, dx, dy, opacity, split = 0, area) {
  const region = area?.region ?? ''
  const channels = split ? separate(i => `<feOffset ${region} in="SourceGraphic" dx="${(i - 1) * split}"/>`) : ''
  return `<filter id="prts-${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="640" height="300" color-interpolation-filters="sRGB">
    ${stencil(cuts, opacity, 'nonzero', area)}
    <feComposite in="SourceGraphic" in2="cuts" operator="out" result="intact"/>
    ${channels}
    <feComposite ${region} ${split ? '' : 'in="SourceGraphic"'} in2="cuts" operator="in"/>
    <feComponentTransfer result="chips"><feFuncA type="linear" slope="${split ? .87 : .68}"/></feComponentTransfer>
    <feOffset in="chips" dx="${dx}" dy="${dy}" result="drift"/>
    <feMerge><feMergeNode in="intact"/><feMergeNode in="drift"/></feMerge>
  </filter>`
}

// Sample the already torn picture. Let the two colour traces reach only
// into missing rows, so the background stays visible through deeper cuts.
function chromaFilter(id, gap, side, power, area) {
  const { region } = area
  // Vary which channel leads without taking another random draw.
  const dx = side * (power % 2 ? 1 : -1) * (4 + Math.round(power / 20))
  const dy = power % 4 < 2 ? -1 : 1
  return `<filter id="prts-chroma-${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="640" height="300" color-interpolation-filters="sRGB">
    ${stencil(gap, 1, 'evenodd', area)}
    <feOffset ${region} in="SourceGraphic" dx="${dx}" dy="${dy}"/>
    <feColorMatrix values=".16 0 0 0 0  0 1.2 0 0 .13  0 0 1.3 0 .18  0 0 0 .83 0" result="cyan"/>
    <feOffset ${region} in="SourceGraphic" dx="${-dx}" dy="${-dy}"/>
    <feColorMatrix values="1.3 0 0 0 .21  0 .2 0 0 0  0 0 1.1 0 .14  0 0 0 .77 0"/>
    <feBlend in2="cyan" mode="screen"/>
    <feComposite ${region} in2="cuts" operator="in" result="fringe"/>
    <feComposite in="SourceGraphic" in2="fringe" operator="over"/>
  </filter>`
}

// Keep a separate stream for the picture so its complexity cannot affect
// the next scene, caption or cooldown. One seed reproduces a whole take.
function rangePicker(seed) {
  return (low, high) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return low + Math.floor(seed / 2 ** 32 * (high - low + 1))
  }
}

// Keep one continuous break on the open side of a blink. Replaying the
// same missing rows after the lid lifts looks like a stuck patch of ink.
function openInterval(start, end, beats) {
  let bestStart = start, bestEnd = start
  for (const beat of beats) {
    if (beat.start >= end) break
    const reopen = beat.release + (beat.end - beat.release) * .45
    if (beat.start - start > bestEnd - bestStart) {
      bestStart = start
      bestEnd = beat.start
    }
    start = Math.max(start, reopen)
  }
  return end - start > bestEnd - bestStart ? [start, end] : [bestStart, bestEnd]
}

export function driftPlan(duration, lossAt, relay, seed, beats = [], lossDuration = 1000) {
  const pick = rangePicker(seed)
  // Depth changes should not reshuffle the timing or shape of the edge hits.
  const pickTear = rangePicker(seed ^ 0x91e10da5)
  const frames = []
  const chroma = []
  const bursts = []
  const colour = (ms, id) => chroma.push({
    offset: ms / duration, easing: 'step-end', filter: id ? `url(#prts-chroma-${id})` : 'none',
  })
  const frame = (ms, gap, filter) => frames.push({
    offset: ms / duration, easing: 'step-end',
    clipPath: gap ? `url(#prts-${gap})` : 'none',
    filter: filter ? `url(#prts-${filter})` : 'none',
  })
  let defs = '', previousY = 0, previousSide = 0, streak = 0
  function schedule(from, until, searching) {
    const stop = Math.min(until, lossAt)
    let start = from + pick(15, 260)
    while (start + 65 <= stop) {
      const side = streak === 2 ? -previousSide : pick(0, 1) ? 1 : -1
      streak = side === previousSide ? streak + 1 : 1
      previousSide = side
      const power = pick(0, 100)
      let y = pick(83, start > 6200 ? 150 : 170)
      if (Math.abs(y - previousY) < 24) y = y > 120 ? y - 38 : y + 38
      previousY = y
      const id = (side < 0 ? 'left-' : 'right-') + start
      // A nick can clear in one step. Other breaks creep in, linger,
      // or relapse briefly after a partial recovery.
      const end = Math.min(stop, start + pick(72, 248) + Math.round(power * .65))
      const span = end - start
      const onset = span > 150 && pick(0, 2) === 0 ? pick(35, 77) : 0
      const recovery = onset + pick(45, 128)
      const relapse = span - recovery > 92 && pick(0, 1) === 1
      const tail = relapse ? pick(31, 65) : 0
      // Consume the same draws even if this hit falls entirely inside a
      // blink. Changing the expression must not move the subsequent faults.
      const mend = onset || recovery + 28 < span
      const damage = damagedEdge({ id, side, centre: y, power, searching, relapse, mend }, pick, pickTear)
      // Distinguish a short cluster of faults from a longer clear read.
      const next = end + (pick(0, 2) ? pick(138, 520) : pick(24, 91))
      const [a, b] = openInterval(start, end, beats)
      if (b - a >= 60) {
        defs += damage.defs
        const at = elapsed => a + elapsed * (b - a) / span
        if (onset) frame(a, 'mend-' + id)
        frame(at(onset), 'gap-' + id, 'drift-' + id)
        colour(at(onset), id)
        if (recovery + 28 < span) frame(at(recovery), 'mend-' + id)
        if (relapse) frame(at(span - tail), 'relapse-' + id)
        // Colour can trail the first restored rows, never the end of the cut.
        colour(Math.min(b, at(recovery + 35 + Math.round(power * .28))))
        frame(b)
        if (power >= 42) {
          // Stale rows can outlast the eye, never a blink, recognition
          // or the next break. Do not draw from either random stream here.
          const blink = beats.find(beat => beat.start >= b)
          bursts.push({ start: at(onset), peakEnd: Math.min(b, at(recovery)),
            end: Math.min(b + 23 + power % 37, next, stop, blink?.start ?? duration),
            side, power, rows: damage.rows })
        }
      }
      start = next
    }
  }
  frame(0)
  colour(0)
  schedule(2200, 4310, true)
  // Leave the diamond pulse and the entire crossover to their own cues.
  const fadeOut = duration - 1250
  schedule(4800, relay ? 5360 : fadeOut, false)
  if (relay) {
    // Follow the alternating outer/inner cuts at the two ends of the relay.
    for (const [start, end, side] of [[5360,5420,1], [5420,5500,-1], [5500,5580,1],
      [6100,6170,-1], [6170,6260,1], [6260,6330,-1]]) {
      bursts.push({ start, peakEnd: end - 18, end, side, power: 85, rows: side > 0 ? outerCut.rows : innerCut.rows })
    }
    schedule(6360, fadeOut, false)
  } else if (lossAt < duration) {
    // The brief clean read and the final iris fragment stay undisturbed.
    const at = fraction => lossAt + fraction * lossDuration
    for (const [from, to, side] of [[0,.14,-1], [.38,.48,1], [.48,.54,-1], [.59,.7,1]]) {
      bursts.push({ start: at(from), peakEnd: at(from ? to - .025 : .09), end: at(to), side,
        power: 100, rows: side > 0 ? shiftCut.rows : slipCut.rows })
    }
  }
  frame(duration)
  colour(duration)
  return { frames, chroma, defs, bursts }
}

// A break may travel inward, then lose individual rows at different
// depths. Hold it in picture coordinates as the gaze passes through it.
function carryBreak(side, centre, rows, pick, include) {
  let gap = '', chips = ''
  let crossing
  let y = Math.round(centre * .22 + pick(108, 160) * .78)
  const count = pick(2, 4)
  const longest = pick(0, count - 1)
  const reach = pick(8, 76)
  for (let i = 0; i < count; i++) {
    const main = i === longest
    const h = main ? pick(3, 6) : pick(1, 3)
    if (main) crossing = { y, height: h }
    const tip = 296 - side * (main ? reach : reach - pick(15, 65))
    let x = 296 + side * pick(62, main ? 185 : 119)
    // Start after the missing edge. Overlapping holes in the even-odd
    // stencil would put back the very pixels we want to drop.
    for (const row of rows) {
      if (row.y < y + h && row.y + row.height > y && side * (row.x - x) < 0) x = row.x
    }
    const length = side * (x - tip)
    gap += `M${x} ${y}H${tip}v${h}H${x}Z`
    if (length > 52) {
      const start = tip + side * pick(10, Math.floor(length * .55))
      const width = pick(7, Math.min(41, Math.floor(length * .38)))
      gap += `M${start} ${y}h${side * width}v${pick(1, h)}H${start}Z`
    }
    // A displaced glint or piece of the diamond can survive beside
    // the missing rows even when most of the iris is still in sync.
    const inner = tip - side * pick(4, 29)
    chips += `M${inner} ${y - 1}H${x}v${h + 3}H${inner}Z`
    include(inner, y - 1, h + 3)
    y += h + pick(0, 4)
  }
  return { gap, chips, crossing }
}

// Walk along the curved silhouette. Broad gaps stay near the rim. A few
// narrow rows can carry the same break much further into the picture.
function damagedEdge({ id, side, centre, power, searching, relapse, mend: needsMend }, pick, pickTear) {
  const through = pickTear(1, 100) <= 40
  const left = side < 0
  const outside = left ? 0 : 640
  const limit = left ? (searching ? 189 : 233) : (searching ? 381 : 358)
  const reach = 32 + power
  let gap = '', mend = '', residual = '', chips = ''
  const rows = []
  // Only the damaged rows feed the colour and displacement passes. Keep
  // the final composite full size so everything outside the cut passes through.
  let top = 300, bottom = 0, reachX = outside
  function include(x, y, height) {
    top = Math.min(top, y)
    bottom = Math.max(bottom, y + height)
    reachX = left ? Math.max(reachX, x) : Math.min(reachX, x)
  }
  const strip = (x, y, height) => `M${outside} ${y}H${x}v${height}H${outside}Z`
  const radius = pick(16, 29) + Math.round(power * .21)
  let y = centre - radius
  while (y < centre + radius) {
    const core = Math.abs(y - centre) <= Math.max(9, radius * .34)
    const height = core ? pick(3, 6 + Math.floor(power / 22)) : pick(1, 4)
    const rim = left ? 96 + .012 * (y - 157) ** 2 : 521 - .018 * (y - 124) ** 2
    const depth = Math.round(reach * (core ? pick(53, 115) : pick(16, 84)) / 100)
    const x = Math.round(left ? Math.min(limit, rim + depth) : Math.max(limit, rim - depth))
    gap += strip(x, y, height)
    rows.push({ x, y, height })
    // A second failure takes neighbouring rows, leaving some of the
    // original break intact instead of replaying the same peak.
    if (relapse && (!core || (y < centre) === left)) residual += strip(x, y, height)
    if (core || pick(0, 4) === 0) {
      const back = Math.round(Math.min(depth, Math.abs(x - rim)) * pick(32, 80) / 100)
      mend += strip(x + side * back, y, height)
      // An isolated thread of the original ink survives inside the gap.
      if (back > 17 && height > 2 && pick(0, 3)) {
        const a = x + side * pick(4, 10)
        const b = a + side * pick(4, Math.min(back - 10, 32))
        gap += `M${a} ${y + 1}H${b}v${pick(1, 2)}H${a}Z`
      }
    }
    const width = Math.min(pick(18, 55), Math.abs(limit - x) + 12)
    const inner = x - side * (width - 12)
    chips += `M${inner} ${y}h${side * width}v${height}H${inner}Z`
    include(inner, y, height)
    y += height + (core ? pick(0, 2) : pick(3, 13))
  }
  let crossing
  if (through) {
    const tear = carryBreak(side, centre, rows, pickTear, include)
    gap += tear.gap
    chips += tear.chips
    if (power >= 62) crossing = tear.crossing
  }
  const clip = (phase, holes) => `<clipPath id="prts-${phase}-${id}"><path clip-rule="evenodd" d="M0 0H640V300H0Z${holes}"/></clipPath>`
  const area = stencilArea(Math.min(outside, reachX) - 2, top - 2, Math.abs(outside - reachX) + 4, bottom - top + 4)
  const defs = clip('gap', gap) + (needsMend ? clip('mend', mend) : '')
    + (relapse ? clip('relapse', residual) : '')
    + chromaFilter(id, gap, side, power, area)
    + edgeFilter('drift-' + id, chips, side * pick(3, 5 + Math.floor(power / 11)), 0, 1, pick(1, 4), area)
  // Continue actual missing rows, including the narrow cut across the
  // diamond on strong hits. Avoid filtering the same pixels twice.
  const edge = rows.filter(r => !crossing || r.y + r.height < crossing.y || r.y > crossing.y + crossing.height)
  edge.sort((a, b) => Math.abs(a.y - centre) - Math.abs(b.y - centre))
  const linked = crossing ? [crossing, edge[0]] : [edge[0], edge.find(r => Math.abs(r.y - edge[0].y) > 9)]
  return { defs, rows: linked.filter(Boolean) }
}

// Sparse traces at both edges of a displaced row also show up over an
// empty transcript. Keep their spacing independent of the eye's timing.
function traces(seed, side, across) {
  const pick = rangePicker(seed)
  return ['#74edff88', '#ff51bd80'].map(colour => {
    const stops = []
    let x = pick(0, 10)
    while (x < 98) {
      const end = x + pick(1, across ? 4 : 10)
      stops.push(`transparent ${x}%, ${colour} ${x}% ${end}%, transparent ${end}%`)
      x = end + pick(2, across ? 17 : 36)
    }
    return `linear-gradient(${side * 90}deg, ${stops.join()})`
  }).join()
}

// The two strips sample live text, including while the user scrolls.
// Use the frame's CSS dimensions so a resize needs no new animation.
function animateRows(local, bursts, duration) {
  const size = n => `var(--prts-eye-width) * ${n / 640}`
  for (const lane of [0, 1]) {
    const frames = []
    const add = (ms, style) => frames.push({ offset: ms / duration, easing: 'step-end', ...style })
    const clear = { opacity: 0, backdropFilter: 'none', backgroundImage: 'none' }
    add(0, clear)
    for (const { start, peakEnd, end, rows, power, side } of bursts) {
      const row = rows[lane]
      if (!row) continue
      const { x, y, height } = row
      const across = x === undefined
      const shift = side * (across || power >= 80 && !lane ? 23 : 10)
      const length = (lane ? 48 : 112) + power + y % 67
      const edge = across ? '0px' : `calc(50% + ${size(side * (x - 320))})`
      const style = {
        top: `calc(var(--prts-eye-local-y) + ${size(y - 150)})`,
        height: `max(1px, calc(${size(height)}))`,
        left: across || side > 0 ? edge : 'auto',
        right: !across && side < 0 ? edge : 'auto',
        width: across ? '100%' : `calc(${size(length)})`,
        backdropFilter: `url(#prts-pull-${shift})`,
        backgroundImage: traces(start * 640 + y, side, across),
      }
      const delay = lane ? Math.min(18, (peakEnd - start) / 3) : 0
      add(start + delay, { ...style, opacity: lane ? .52 : .8 })
      // Step-end holds the row geometry and the trace through recovery.
      // Only the strength and the sampled filter change at the peak.
      if (peakEnd < end) add(peakEnd, { opacity: lane ? .14 : .29, backdropFilter: 'url(#prts-signal-fringe)' })
      add(end, clear)
    }
    if (frames.length === 1) continue
    add(duration, clear)
    const strip = local.ownerDocument.createElement('div')
    strip.setAttribute('data-prts-signal-row', '')
    local.append(strip)
    strip.animate(frames, { duration })
  }
}

export function prepareDrift(document, duration, lossAt, relay, beats, lossDuration) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const { defs, frames, chroma, bursts } = driftPlan(duration, lossAt, relay, seed, beats, lossDuration)
  const filters = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
  filters.innerHTML = defs
  return { filters, frames, chroma, bursts }
}

export function animateDrift(eye, duration, { filters, frames, chroma, bursts }) {
  eye.ownerSVGElement.append(filters)
  eye.animate(frames, { duration })
  eye.closest('[data-prts-eye-chroma]').animate(chroma, { duration })
  animateRows(eye.closest('[data-prts-signal-local]'), bursts, duration)
}

// Share these scan lines between the SVG stencils and the transcript.
function scanCut(side, runs) {
  const path = runs.map(([left, right, y, h]) => `M${left} ${y}H${right}v${h}H${left}Z`).join('')
  // Long cuts already displace the iris. Overlap only the last few
  // pixels at the rim so the transcript continues out from that side.
  const rows = runs.map(([left, right, y, height]) => ({
    x: side < 0 ? Math.min(right, left + 56) : Math.max(left, right - 56), y, height,
  }))
  return { path, rows }
}
const innerCut = scanCut(-1, [[114,151,171,4], [95,133,148,3]])
const outerCut = scanCut(1, [[459,512,139,6], [483,519,101,4]])
const slipCut = scanCut(-1, [[92,520,112,11], [154,448,162,7]])
const shiftCut = scanCut(1, [[93,483,129,5], [120,450,95,5]])

// One side loses sync at a time. A few short slips travel down the
// inner lid, while a longer break shears the far lashes upwards.
const inner = innerCut.path + `M130 112h28v3h-28Z M106 127h24v4h-24Z M120 131h16v5h-16Z
  M101 151h12v6h-12Z M142 175h18v6h-18Z M153 188h25v3h-25Z
  M162 191h11v4h-11Z M182 198h19v3h-19Z M188 205h36v4h-36Z M209 209h22v5h-22Z`
const outer = outerCut.path + `M450 81h32v4h-32Z M464 85h11v6h-11Z M524 111h26v4h-26Z
  M474 120h18v5h-18Z M491 125h38v4h-38Z M466 145h22v3h-22Z
  M448 167h32v4h-32Z M455 171h13v6h-13Z M420 191h25v3h-25Z
  M348 49h29v3h-29Z M366 52h17v5h-17Z M377 68h49v3h-49Z M405 71h13v6h-13Z
  M429 92h42v3h-42Z M440 95h17v5h-17Z M379 205h32v5h-32Z M398 201h19v4h-19Z
  M438 177h28v6h-28Z M429 183h17v4h-17Z M465 155h42v4h-42Z M496 133h25v3h-25Z M500 108h35v3h-35Z`

// Each damaged scan band starts at y and eats leftwards to x. Adjacent
// bands fail at different times. Even the deepest cut preserves the left
// of the diamond and a strip of the original pink reflection.
const bands = [
  // y, x at maximum exposure, delay in drawing units, optional detached fragments
  [0, 444, 78], [58, 402, 64], [67, 424, 76], [72, 355, 32], [76, 390, 56],
  [85, 332, 14], [89, 350, 4], [96, 301, 28], [101, 317, 24], [106, 270, 8],
  [111, 292, 31], [114, 275, 5, x => `M${x + 22} 116h29v3h-29Z`], [127, 242, 12], [130, 271, 0], [142, 280, 10],
  [146, 260, 0, x => `M${x - 29} 150h19v3h-19Z`], [155, 273, 21], [159, 218, -70], [163, 241, -34], [170, 223, -8, x => `M${x + 36} 173h38v4h-38Z M${x + 30} 177h13v2h-13Z`],
  [179, 245, -30], [184, 210, -48], [187, 282, 24], [193, 261, -2], [205, 288, 4],
  [211, 328, 45], [214, 301, 16], [219, 384, 62], [226, 426, 72],
]

function relayCuts() {
  return [184, 114, 55, 0, 24].map((shift, stage) => {
    const starts = bands.map(([, x, delay]) => Math.min(640, x + Math.round(shift * (1 + delay / 120))))
    // A few isolated reads survive on the exposed side of the break.
    const remnants = bands.map(([, , , fragment], i) => fragment?.(starts[i])).join('')
    const clip = (side, close, bleed) => {
      let edge = `M${starts[0] - bleed} 0`
      for (let i = 1; i < bands.length; i++) {
        // Extend the rear image by a pixel under the foreground so
        // antialiasing at a shared cut cannot leave a dark hairline.
        const y = bands[i][0] + Math.sign(starts[i] - starts[i - 1]) * bleed
        edge += `V${y}H${starts[i] - bleed}`
      }
      return `<clipPath id="prts-${side}-${stage}"><path clip-rule="evenodd" d="${edge}V300H${close}V0Z${remnants}"/></clipPath>`
    }
    return clip('front', 0, 0) + clip('back', 640, 1)
  }).join('')
}

// A few adjacent scan lines lose lock together. Feather each end with
// short, uneven runs so a missing region reads as a signal break.
function scanMask(id, runs) {
  const path = runs.map(([y, height, left, right], i) => {
    const cut = Math.min(2, height / 3)
    const lead = 5 + (i * 17) % 29
    const tail = 3 + (i * 11) % 19
    return `M${left} ${y}H${right}v${cut}h${tail}V${y + height}H${left - lead}v-${cut}H${left}Z`
  }).join('')
  return `<clipPath id="prts-${id}"><path d="${path}"/></clipPath>`
}

// The closed lid comes in on separate scan lines. One packet briefly
// falls out before the upper lid lifts and the last rows catch up.
const acquisition = [
  [[137, 19, 403, 548], [160, 5, 80, 307], [167, 3, 121, 222], [173, 6, 109, 232],
    [181, 2, 136, 320], [185, 4, 229, 411], [193, 2, 260, 372], [214, 6, 407, 508]],
  [[120, 44, 65, 540], [164, 12, 105, 321], [164, 12, 410, 541], [176, 6, 90, 407],
    [184, 9, 203, 493], [193, 13, 176, 361], [197, 42, 384, 522]],
  [[114, 41, 320, 570], [159, 9, 91, 225], [171, 3, 113, 314], [179, 5, 120, 423],
    [189, 9, 286, 458], [202, 3, 114, 400], [209, 28, 349, 553]],
  [[0, 108, 62, 567], [111, 5, 207, 518], [119, 19, 91, 557], [138, 4, 75, 322],
    [144, 28, 62, 569], [172, 3, 305, 532], [175, 18, 69, 550], [195, 62, 74, 567]],
]

// Two time samples of the same fixation. The trailing side carries the
// long delay. Neighbouring lines catch up first, away from the diamond.
const trails = [
  [[89, 4, 317, 395], [100, 11, 336, 407], [112, 3, 353, 415], [139, 5, 359, 417],
    [146, 14, 330, 405], [162, 3, 337, 386], [177, 6, 323, 395], [189, 4, 306, 374]],
  [[94, 4, 349, 422], [117, 8, 341, 420], [135, 3, 369, 401],
    [166, 8, 328, 404], [185, 3, 342, 387], [198, 5, 294, 366]],
  [[92, 5, 173, 257], [104, 10, 154, 243], [115, 3, 163, 225], [131, 6, 155, 228],
    [139, 2, 176, 249], [159, 12, 157, 255], [172, 4, 175, 233], [189, 4, 180, 274]],
  [[98, 4, 190, 248], [120, 9, 154, 238], [143, 3, 177, 249],
    [151, 6, 157, 241], [180, 7, 164, 262], [197, 2, 194, 274]],
]

// A whole section drops on the right. After a clean read the upper
// channel fails, then independent horizontal bands lose sync. A sliver
// of the original iris survives beyond the last line of dialogue.
const lossMasks = [
  [[0, 78, 30, 348], [78, 10, 41, 426], [88, 25, 64, 372], [113, 5, 49, 468],
    [119, 45, 54, 347], [164, 7, 48, 390], [173, 2, 91, 490], [177, 85, 45, 549]],
  [[26, 9, 115, 225], [48, 4, 162, 301], [76, 3, 199, 370], [85, 14, 88, 235],
    [101, 8, 138, 496], [112, 42, 73, 392], [154, 9, 107, 533], [164, 32, 77, 462],
    [197, 5, 175, 396], [206, 33, 139, 515]],
  [[55, 3, 145, 354], [91, 6, 228, 456], [100, 3, 119, 244], [114, 17, 186, 438],
    [131, 8, 132, 392], [139, 11, 165, 364], [152, 4, 109, 323], [166, 17, 243, 524],
    [183, 3, 204, 468], [201, 7, 147, 323], [213, 2, 239, 419]],
  [[91, 3, 257, 319], [115, 5, 170, 249], [127, 11, 212, 354], [138, 9, 211, 323],
    [151, 3, 254, 367], [165, 5, 304, 409], [179, 17, 214, 322], [198, 2, 191, 265]],
  [[127, 2, 244, 290], [135, 4, 263, 332], [140, 8, 235, 324], [151, 2, 257, 309],
    [182, 3, 242, 276], [190, 1, 202, 268]],
]

// Separate only the outer contour. The blur and coloured echoes follow
// the live alpha of the lashes, leaving the iris and reflections intact.
const fringe = `<filter id="prts-lash-drift" filterUnits="userSpaceOnUse" x="0" y="0" width="640" height="300" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="1.1 .45" x="365" y="18" width="210" height="152" result="rim"/>
  <feFlood flood-color="#76edff" flood-opacity=".66"/>
  <feComposite in2="rim" operator="in"/>
  <feOffset dx="4" dy="-1" result="cyan"/>
  <feFlood flood-color="#cc75ff" flood-opacity=".74"/>
  <feComposite in2="rim" operator="in"/>
  <feOffset dx="-2" dy="2" result="purple"/>
  <feMerge><feMergeNode in="cyan"/><feMergeNode in="purple"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>`

export function corruptionDefs(relay, loss) {
  let defs = fringe
  for (const dx of [-23, -10, 10, 23]) {
    defs += `<filter id="prts-pull-${dx}" color-interpolation-filters="sRGB">
      ${separate(i => `<feOffset in="SourceGraphic" dx="${dx + (i - 1) * Math.sign(dx) * 3}"/>`)}
    </filter>`
  }
  acquisition.forEach((runs, i) => { defs += scanMask('acquire-' + i, runs) })
  trails.forEach((runs, i) => { defs += scanMask('lag-' + i, runs) })
  if (relay) {
    // Keep the unbroken image full size. Only the thin patches around
    // the two lash edges need a stencil and a displaced copy.
    defs += edgeFilter('edge-slip', inner, -11, 3, .74, 0, stencilArea(88, 104, 144, 116))
    defs += edgeFilter('edge-break', outer, 21, -3, 1, 0, stencilArea(340, 44, 216, 172))
    defs += relayCuts()
  }
  if (loss) {
    lossMasks.forEach((runs, i) => { defs += scanMask('loss-' + i, runs) })
    defs += edgeFilter('row-slip', slipCut.path + 'M104 83H476v9H104Z M210 186H533v3H210Z', -27, 0, 1)
    defs += edgeFilter('row-shift', shiftCut.path + 'M105 165H537v19H105Z M139 206H527v4H139Z', 38, 0, 1)
  }
  return defs
}
