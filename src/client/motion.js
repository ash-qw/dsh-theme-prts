export const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export function isMotionReduced(mode, media) {
  return mode === 'reduced' || (mode !== 'on' && media?.matches === true)
}

// The controller publishes the effective local mode without changing the saved preference.
export function themeMotionReduced(window) {
  const mode = window?.document?.documentElement?.dataset.prtsMotion
  return mode ? mode === 'reduced' : window?.matchMedia?.(MOTION_QUERY)?.matches === true
}
