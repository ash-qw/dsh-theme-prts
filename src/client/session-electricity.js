import { readElectricityPoses } from '../assets/session-electricity-motion.js'
import { mountSessionPathEffect, SESSION_EFFECT_WIDTH } from './session-path-effect.js'

const ELECTRICITY_POSE_MS = 110
// The highlight follows the same geometry as the main arc.
const ELECTRICITY_LINES = [0, 1, 1]
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
let electricityMotion
let electricityGradientId = 0

function electricityPaths(pose) {
  const points = [[0, 0]]
  for (let i = 8; i < pose.length; i += 2) points.push([pose[i], -pose[i + 1]])
  points.push([SESSION_EFFECT_WIDTH, 0])

  function yAt(x) {
    const i = points.findIndex(point => point[0] >= x)
    if (i < 1) return 0
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    return +(y0 + (y1 - y0) * (x - x0) / (x1 - x0)).toFixed(2)
  }

  function wing(center, radius, rise) {
    const left = center - radius
    const right = center + radius
    const peak = yAt(center) - rise
    return `M ${left} ${yAt(left)} Q ${center - radius * .5} ${peak} ${center} ${peak} T ${right} ${yAt(right)}`
  }

  const [lc, lr, lh, rc, rr, rh] = pose
  // A fixed x grid keeps peaks anchored while the browser interpolates heights.
  const line = Array.from({length:SESSION_EFFECT_WIDTH + 1}, (_, x) => `${x} ${yAt(x)}`).join(' L ')
  return [wing(lc, lr, lh) + ' ' + wing(rc, rr, rh), 'M ' + line]
}

function highlightFrames(poses) {
  const samples = poses.map(pose => {
    let rise = 0
    for (let i = 9; i < pose.length; i += 2) rise = Math.max(rise, pose[i])
    return { start: pose[6], width: pose[7] - pose[6], intensity: Math.min(1, rise / 22) }
  })
  // Blend neighbouring samples across the loop so a one-pose spike cannot flash or relocate the highlight.
  const weights = [1, 2, 3, 4, 3, 2, 1]
  return samples.map((_, index) => {
    let start = 0, width = 0, intensity = 0
    for (const [i, weight] of weights.entries()) {
      const sample = samples[(index + i - 3 + samples.length) % samples.length]
      start += sample.start * weight / 16
      width += sample.width * weight / 16
      intensity += sample.intensity * weight / 16
    }
    return {
      maskPosition: `${start}px 50%`,
      maskSize: `${width}px 64px`,
      opacity: .7 * intensity * intensity,
    }
  })
}

function getElectricityMotion() {
  if (!electricityMotion) {
    const source = readElectricityPoses()
    const loop = [...source.slice(15), ...source.slice(0, 15)]
    const highlights = highlightFrames(loop)
    const paths = loop.map(electricityPaths)
    const frames = ELECTRICITY_LINES.map((line, index) => {
      const sequence = paths.map((pose, i) => ({
        d: `path("${pose[line]}")`, easing: 'ease-in-out',
        ...(index === 2 && highlights[i]),
      }))
      return [...sequence, sequence[0]]
    })
    electricityMotion = { frames, still: paths[0], stillHighlight: highlights[0] }
  }
  return electricityMotion
}

export function createSessionElectricity(lifeline, geometry) {
  const document = lifeline.ownerDocument
  const svg = tag => document.createElementNS(SVG_NAMESPACE, tag)
  const group = svg('g')
  group.setAttribute('data-prts-session-electricity', '')
  group.setAttribute('display', 'none')
  const gradient = svg('linearGradient')
  gradient.id = 'prts-electricity-' + ++electricityGradientId
  gradient.setAttribute('gradientUnits', 'userSpaceOnUse')
  gradient.setAttribute('x2', SESSION_EFFECT_WIDTH)
  for (const [offset, color, opacity] of [
    [0, 'back', 0], [.18, 'back', .85], [.53, 'core', 1], [.83, 'core', .85], [1, 'core', 0],
  ]) {
    const stop = svg('stop')
    stop.setAttribute('offset', offset)
    stop.setAttribute('stop-color', `var(--prts-electricity-${color})`)
    stop.setAttribute('stop-opacity', opacity)
    gradient.append(stop)
  }
  group.append(gradient)
  const { frames, still, stillHighlight } = getElectricityMotion()
  const paths = ELECTRICITY_LINES.map((line, index) => {
    const path = svg('path')
    path.setAttribute('data-prts-electricity-strand', String(index - 1))
    path.setAttribute('d', still[line])
    if (index === 2) Object.assign(path.style, stillHighlight)
    if (index === 1) path.setAttribute('stroke', `url(#${gradient.id})`)
    group.append(path)
    return path
  })
  // A zero-height SVG transform has no stroke. Leave a separate, truly
  // horizontal line in the same coordinate system when the arc settles.
  const baseline = svg('line')
  baseline.setAttribute('x2', SESSION_EFFECT_WIDTH)
  baseline.setAttribute('stroke', paths[1].getAttribute('stroke'))
  baseline.setAttribute('vector-effect', 'non-scaling-stroke')
  baseline.style.opacity = 0
  group.append(baseline)
  const effect = mountSessionPathEffect(lifeline, geometry, group, paths, frames, (frames[0].length - 1) * ELECTRICITY_POSE_MS)
  return {
    sync: effect.sync,
    setRest(amount) {
      // Fade the non-scaling strokes before the transform collapses. Let
      // the baseline build up first so the overlapping strokes stay bright.
      for (const path of paths) {
        path.style.scale = amount ? '1 ' + (1 - amount) : ''
        path.style.strokeOpacity = amount ? 1 - amount * amount : ''
      }
      baseline.style.opacity = amount
    },
    dispose: effect.dispose,
  }
}
