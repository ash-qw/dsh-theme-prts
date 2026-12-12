import { mountSessionPathEffect, SESSION_EFFECT_WIDTH } from './session-path-effect.js'

const BEAT_SECONDS = 60 / 96
const LOOP_BEATS = 24
const LOOP_SECONDS = LOOP_BEATS * BEAT_SECONDS
// Gravity in the effect's SVG units per second squared.
const GRAVITY = 200
const LEFT = .20
const MIDDLE = .53
const RIGHT = .81
// Each line is a bar of 4/4: onset in beats, stroke strength, and impact point.
// A sparse call returns with an extra tap, then alternating hands build to a final accent.
const STRIKES = [
  [.20, .83, LEFT], [1.72, .24, RIGHT], [2.02, .97, MIDDLE], [3.48, .43, LEFT],
  [4.06, .84, RIGHT], [4.53, .27, LEFT], [5.46, .46, RIGHT], [5.76, .23, LEFT], [6.03, 1, MIDDLE],
  [8.06, .72, LEFT], [9.72, .22, RIGHT], [10.04, .86, MIDDLE], [10.56, .35, RIGHT], [11.52, .57, LEFT],
  [12.18, .86, RIGHT], [13.48, .38, LEFT], [13.80, .49, RIGHT], [14.10, .68, LEFT], [14.43, 1, MIDDLE],
  [16.25, .58, RIGHT], [17.05, .93, MIDDLE], [18.73, .32, LEFT], [19.05, .70, RIGHT],
  [20.03, .48, LEFT], [20.60, .42, RIGHT], [21.10, .54, MIDDLE], [21.50, .67, LEFT], [21.84, .80, RIGHT], [22.12, 1, MIDDLE],
]
let sandMotion

function getSandMotion() {
  if (sandMotion) return sandMotion
  let seed = 1867
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // A fixed bed of grains, with different responses to the same contact impulse.
  const grainCount = 1750
  const grains = Array.from({ length: grainCount }, (_, i) => ({
    position: (i + random()) / grainCount,
    response: .04 + .96 * random() ** 1.35,
    width: (.12 + random() * .24).toFixed(2),
    tone: i % 3,
    landing: 0,
  }))

  const bed = [`M0 0H${SESSION_EFFECT_WIDTH}`]
  for (let i = 0; i < grains.length; i += 5) {
    const grain = grains[i]
    bed.push(`M${(grain.position * SESSION_EFFECT_WIDTH).toFixed(3)} ${(-.7 * grain.response).toFixed(3)}h${grain.width}`)
  }
  const strikes = STRIKES.map(([beat, force, center]) => {
    const onset = beat * BEAT_SECONDS
    const marks = [[], [], []]
    let airtime = 0
    for (const grain of grains) {
      // A strike couples only through the drumhead. Airborne grains finish their own flight.
      if (grain.landing > onset) continue
      // Softer taps dislodge a smaller share of the grains in contact with the head.
      if (random() > .50 + .4 * force) continue
      const distance = (grain.position - center) / .32
      const impact = Math.max(0, 1 - distance ** 2) ** 2
      const peak = (7 + 18 * impact) * force * grain.response
      const speed = Math.sqrt(2 * GRAVITY * peak)
      const duration = 2 * speed / GRAVITY
      grain.landing = onset + duration
      airtime = Math.max(airtime, duration)
      const x = (grain.position * SESSION_EFFECT_WIDTH).toFixed(3)
      marks[grain.tone].push(`M${x} ${(-speed).toFixed(3)}h${grain.width}`)
    }

    // Store -v as each mark's y. A single transform moves the whole batch to
    // y = -v*t + g*t²/2; the drumhead clips each grain as it touches down.
    const frames = [{ offset: 0, visibility: 'hidden', easing: 'steps(1, end)' }]
    const steps = Math.max(1, Math.ceil(airtime * 30))
    for (let step = 0; step <= steps; step++) {
      const time = airtime * step / steps
      frames.push({
        offset: (onset + time) / LOOP_SECONDS,
        transform: `translateY(${GRAVITY * time ** 2 / 2}px) scaleY(${time})`,
        visibility: step === steps ? 'hidden' : 'visible',
      })
    }
    frames.push({ ...frames.at(-1), offset: 1 })
    return { textures: marks.map(layer => layer.join('')), frames }
  })
  sandMotion = { bed: bed.join(''), strikes }
  return sandMotion
}

export function createSessionResonance(lifeline, geometry) {
  const svg = tag => lifeline.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag)
  const group = svg('g')
  group.setAttribute('data-prts-session-resonance', '')
  group.setAttribute('display', 'none')
  const bed = svg('path')
  bed.setAttribute('data-prts-grain-bed', '')
  const motion = getSandMotion()
  bed.setAttribute('d', motion.bed)
  const air = svg('svg')
  air.setAttribute('y', '-26')
  air.setAttribute('width', SESSION_EFFECT_WIDTH)
  air.setAttribute('height', '26')
  air.setAttribute('viewBox', `0 -26 ${SESSION_EFFECT_WIDTH} 26`)
  air.setAttribute('overflow', 'hidden')
  group.append(air, bed)

  const batches = motion.strikes.map(({ textures }) => {
    const batch = svg('g')
    batch.setAttribute('data-prts-sand-flight', '')
    batch.style.visibility = 'hidden'
    textures.forEach((d, tone) => {
      const path = svg('path')
      path.setAttribute('data-prts-grain-layer', String(tone))
      path.setAttribute('d', d)
      batch.append(path)
    })
    air.append(batch)
    return batch
  })
  return mountSessionPathEffect(lifeline, geometry, group, batches, motion.strikes.map(batch => batch.frames), LOOP_SECONDS * 1000)
}
