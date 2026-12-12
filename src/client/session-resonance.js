import { mountSessionPathEffect, SESSION_EFFECT_WIDTH } from './session-path-effect.js'

const RESONANCE_SECONDS = 8
// Onset (seconds), horizontal center, spread and peak height in the electric arc's coordinates.
const RESONANCE_PULSES = [
  [.18, 51, 32, 18], [.93, 108, 37, 25], [1.53, 127, 23, 10],
  [2.32, 81, 42, 26], [2.77, 36, 23, 12], [3.86, 115, 32, 17],
  [4.63, 68, 40, 24], [5.01, 131, 21, 13], [5.92, 96, 35, 22],
  [6.7, 42, 30, 16],
]
let resonanceMotion

function grainHeight(phase, peak) {
  if (phase < 0 || phase >= 1.35) return 0
  // A short second flight follows impact, under the same acceleration.
  if (phase > 1) {
    phase = (phase - 1) / .35
    peak *= .35 ** 2
  }
  return 4 * peak * phase * (1 - phase)
}

function getResonanceMotion() {
  if (resonanceMotion) return resonanceMotion
  let seed = 1867
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  const frameCount = RESONANCE_SECONDS * 16
  resonanceMotion = [0, 1].map(layer => {
    const grains = Array.from({length:56}, (_, i) => {
      const x = (i + (layer + .5) / 2 + (random() - .5) * .35) * SESSION_EFFECT_WIDTH / 56
      const response = .2 + .8 * random()
      const delay = random() * .07
      const drift = (random() - .5) * .16
      const flights = []
      for (const [onset, center, spread, height] of RESONANCE_PULSES) {
        const distance = Math.abs(x - center) / spread
        if (distance >= 1) continue
        const peak = height * response * (1 - distance * distance) ** 2
        flights.push({start:onset + distance * .12 + delay, peak, duration:Math.sqrt(peak) * .16})
      }
      return {x, flights, drift}
    })

    function pose(time) {
      return grains.map(({x, flights, drift}) => {
        let rise = 0
        for (const flight of flights) {
          rise = Math.max(rise, grainHeight((time - flight.start) / flight.duration, flight.peak))
        }
        // Round caps on independent short segments draw a layer of separate grains in one path.
        return `M${(x + rise * drift).toFixed(2)} ${(-rise).toFixed(2)}h.18`
      }).join(' ')
    }
    const poses = Array.from({length:frameCount + 1}, (_, i) => pose(i / 16))
    return {still:poses[44], frames:poses.map(d => ({d:`path("${d}")`}))}
  })
  return resonanceMotion
}

export function createSessionResonance(lifeline, geometry) {
  const svg = tag => lifeline.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag)
  const group = svg('g')
  group.setAttribute('data-prts-session-resonance', '')
  group.setAttribute('display', 'none')
  const bed = svg('path')
  bed.setAttribute('data-prts-grain-bed', '')
  bed.setAttribute('d', `M0 0H${SESSION_EFFECT_WIDTH}`)
  group.append(bed)
  const motion = getResonanceMotion()
  const paths = motion.map(({still}, layer) => {
    const path = svg('path')
    path.setAttribute('data-prts-grain-layer', String(layer))
    path.setAttribute('d', still)
    group.append(path)
    return path
  })
  return mountSessionPathEffect(lifeline, geometry, group, paths, motion.map(track => track.frames), RESONANCE_SECONDS * 1000)
}
