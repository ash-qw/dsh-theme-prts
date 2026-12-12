// Source width shared by the sidebar effects.
export const SESSION_EFFECT_WIDTH = 176
const sessionEffectGroups = new WeakMap()

export function positionSessionPathEffect(lifeline, { start, end, baseline, lift }) {
  const group = sessionEffectGroups.get(lifeline)
  if (!group) return
  if (group.hasAttribute('data-prts-session-resonance')) {
    const base = baseline + Math.min(lift, baseline * .58)
    group.style.left = start + 'px'
    group.style.top = '2px'
    group.style.width = (end - start) + 'px'
    group.style.height = (base - 2) + 'px'
    group.hidden = false
    return
  }
  const base = baseline + lift * .65
  const scaleX = (end - start) / SESSION_EFFECT_WIDTH
  const scaleY = Math.min(scaleX / 2, (base - 2) / 26)
  group.setAttribute('transform', `translate(${start} ${base}) scale(${scaleX} ${scaleY})`)
  group.removeAttribute('display')
}

export function mountSessionPathEffect(lifeline, geometry, group, paths, frames, duration, parent = lifeline) {
  parent.append(group)
  sessionEffectGroups.set(lifeline, group)
  if (geometry) positionSessionPathEffect(lifeline, geometry)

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
        && (!('d' in frames[0][0]) || lifeline.ownerDocument.defaultView?.CSS?.supports?.('d', 'path("M 0 0 L 1 1")'))) {
        animations = paths.map((path, index) => path.animate(frames[index], {
          duration,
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
      sessionEffectGroups.delete(lifeline)
    },
  }
}
