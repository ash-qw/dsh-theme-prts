import { mountSessionPathEffect } from './session-path-effect.js'

export const SAND_SHEET = Object.freeze({ width: 240, height: 32, columns: 12, frames: 360, fps: 24 })
const sandRows = Math.ceil(SAND_SHEET.frames / SAND_SHEET.columns)
// Translate the pre-masked sheet behind the single-frame clip. Animating
// mask-position would invalidate style and repaint on every display tick.
const sandFrames = Array.from({ length: SAND_SHEET.frames }, (_, frame) => ({
  offset: frame / SAND_SHEET.frames,
  transform: `translate(${-100 * (frame % SAND_SHEET.columns) / SAND_SHEET.columns}%, ${-100 * Math.floor(frame / SAND_SHEET.columns) / sandRows}%)`,
  easing: 'steps(1, end)',
}))
sandFrames.push({ ...sandFrames[0], offset: 1 })

export function createSessionResonance(lifeline, geometry) {
  const document = lifeline.ownerDocument
  const group = document.createElement('span')
  group.setAttribute('data-prts-session-resonance', '')
  group.setAttribute('aria-hidden', 'true')
  group.hidden = true
  const grains = document.createElement('span')
  grains.setAttribute('data-prts-sand-frames', '')
  grains.style.width = `${SAND_SHEET.columns * 100}%`
  grains.style.height = `${sandRows * 100}%`
  // Clip before scaling so adjacent rows of the sprite sheet can't show
  // above the current frame as it settles. Keep the bed at full height.
  const tile = document.createElement('span')
  tile.style.cssText = 'position:absolute;inset:0;overflow:clip;transform-origin:bottom'
  tile.append(grains)
  const bed = document.createElement('span')
  bed.setAttribute('data-prts-grain-bed', '')
  group.append(tile, bed)
  const effect = mountSessionPathEffect(lifeline, geometry, group, [grains], [sandFrames],
    SAND_SHEET.frames / SAND_SHEET.fps * 1000, lifeline.ownerSVGElement.parentElement)
  return {
    setRest(amount) {
      tile.style.scale = amount ? '1 ' + (1 - amount) : ''
      tile.style.opacity = amount ? 1 - amount : ''
    },
    sync(state) {
      grains.toggleAttribute('hidden', !state.running || state.reduced)
      effect.sync(state)
    },
    dispose: effect.dispose,
  }
}
