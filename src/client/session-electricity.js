import { readElectricityPoses } from '../assets/session-electricity-motion.js'

const ELECTRICITY_WIDTH = 176
const ELECTRICITY_POSE_MS = 110
// The highlight follows the same geometry as the main arc.
const ELECTRICITY_LINES = [0, 1, 1]
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const electricityGroups = new WeakMap()
let electricityMotion
let electricityGradientId = 0

function electricityPaths(pose) {
  const points = [[0, 0]]
  for (let i = 8; i < pose.length; i += 2) points.push([pose[i], -pose[i + 1]])
  points.push([ELECTRICITY_WIDTH, 0])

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
  const line = Array.from({length:ELECTRICITY_WIDTH + 1}, (_, x) => `${x} ${yAt(x)}`).join(' L ')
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

export function positionSessionElectricity(lifeline, { start, end, baseline, lift }) {
  const group = electricityGroups.get(lifeline)
  if (!group) return
  const base = baseline + lift * .65
  const scaleX = (end - start) / ELECTRICITY_WIDTH
  // One horizontal unit spans four source pixels and one vertical unit spans two.
  const scaleY = Math.min(scaleX / 2, (base - 2) / 26)
  group.setAttribute('transform', `translate(${start} ${base}) scale(${scaleX} ${scaleY})`)
  group.removeAttribute('display')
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
  gradient.setAttribute('x2', ELECTRICITY_WIDTH)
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
  lifeline.append(group)
  electricityGroups.set(lifeline, group)
  if (geometry) positionSessionElectricity(lifeline, geometry)

  let animations = []
  let playbackRate = 1
  function cancelAnimations() {
    for (const animation of animations) animation.cancel()
    animations = []
  }

  return {
    sync({ running, reduced, speed }) {
      if (reduced) {
        cancelAnimations()
        return
      }
      if (running && animations.length === 0 && typeof paths[0].animate === 'function'
        && document.defaultView?.CSS?.supports?.('d', 'path("M 0 0 L 1 1")')) {
        animations = paths.map((path, index) => path.animate(frames[index], {
          duration: (frames[index].length - 1) * ELECTRICITY_POSE_MS,
          iterations: Infinity,
        }))
        playbackRate = 1
      }
      for (const animation of animations) {
        if (playbackRate !== speed) animation.updatePlaybackRate(speed)
        if (running && animation.playState === 'paused') animation.play()
        if (!running && animation.playState === 'running') animation.pause()
      }
      playbackRate = speed
    },
    dispose() {
      cancelAnimations()
      group.remove()
      electricityGroups.delete(lifeline)
    },
  }
}
