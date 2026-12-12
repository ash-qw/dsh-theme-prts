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

  const [lc, lr, lh, rc, rr, rh, start, end] = pose
  // A fixed x grid keeps peaks anchored while the browser interpolates heights.
  const line = Array.from({length:SESSION_EFFECT_WIDTH + 1}, (_, x) => `${x} ${yAt(x)}`).join(' L ')
  return [wing(lc, lr, lh) + ' ' + wing(rc, rr, rh), 'M ' + line,
    `polygon(${start}px -32px, ${end}px -32px, ${end}px 8px, ${start}px 8px)`]
}

function getElectricityMotion() {
  if (!electricityMotion) {
    const paths = readElectricityPoses().map(electricityPaths)
    const loop = [...paths.slice(15), ...paths.slice(0, 15), paths[15]]
    const frames = ELECTRICITY_LINES.map((line, index) => loop.map(pose => ({
      d: `path("${pose[line]}")`, easing: 'ease-in-out', ...(index === 2 && {clipPath:pose[2]}),
    })))
    electricityMotion = { frames, still: loop[0] }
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
  const { frames, still } = getElectricityMotion()
  const paths = ELECTRICITY_LINES.map((line, index) => {
    const path = svg('path')
    path.setAttribute('data-prts-electricity-strand', String(index - 1))
    path.setAttribute('d', still[line])
    if (index === 2) path.style.clipPath = still[2]
    if (index === 1) path.setAttribute('stroke', `url(#${gradient.id})`)
    group.append(path)
    return path
  })
  return mountSessionPathEffect(lifeline, geometry, group, paths, frames, (frames[0].length - 1) * ELECTRICITY_POSE_MS)
}
