import sharp from 'sharp'
import { SAND_SHEET } from '../src/client/session-resonance.js'

const BEAT_SECONDS = 60 / 96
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

export function createSandStrikes() {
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
    width: .12 + random() * .24,
    tone: i % 3,
    landing: 0,
  }))

  return STRIKES.map(([beat, force, center]) => {
    const onset = beat * BEAT_SECONDS
    const launches = []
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
      launches.push({ grain, speed, duration })
    }
    return { onset, launches }
  })
}

// Rasterize one loop at build time. Frames contain only airborne grains;
// the stationary bed is a separate layer so it remains visible with motion reduced.
export async function buildSandSheet() {
  const { width, height, frames, columns, fps } = SAND_SHEET
  const stride = columns * width
  const sheetHeight = Math.ceil(frames / columns) * height
  const alpha = Buffer.alloc(stride * sheetHeight)
  for (const { onset, launches } of createSandStrikes()) {
    for (const { grain, speed, duration } of launches) {
      const x = Math.min(width - 1, grain.position * width)
      const ix = Math.floor(x)
      for (let frame = Math.ceil(onset * fps); frame < (onset + duration) * fps && frame < frames; frame++) {
        const time = frame / fps - onset
        const rise = speed * time - GRAVITY * time * time / 2
        const y = height - rise * height / 26
        const iy = Math.floor(y)
        const origin = Math.floor(frame / columns) * height * stride + frame % columns * width
        // Subpixel coverage keeps the grains fine at actual sidebar sizes.
        for (let dy = 0; dy < 2; dy++) {
          if (iy + dy < 0 || iy + dy >= height) continue
          for (let dx = 0; dx < 2 && ix + dx < width; dx++) {
            const coverage = (1 - Math.abs(x - ix - dx)) * (1 - Math.abs(y - iy - dy))
            const opacity = coverage * (.48 + grain.width) * (.9 + grain.tone * .04)
            const index = origin + (iy + dy) * stride + ix + dx
            alpha[index] += Math.round((255 - alpha[index]) * opacity)
          }
        }
      }
    }
  }
  // A grayscale alpha mask takes one decoded image, shared by all colors.
  return sharp({ create: { width: stride, height: sheetHeight, channels: 3, background: '#fff' } })
    .joinChannel(alpha, { raw: { width: stride, height: sheetHeight, channels: 1 } })
    .png({ palette: true, colours: 16, dither: 0 }).toBuffer()
}
