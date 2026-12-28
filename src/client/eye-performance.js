// Plan once on the original 9 s timeline, before extending the reading interval.
// Pausing, seeking and reparenting the signal must keep the same expression.
export function planEyeMotion({ random = Math.random, kind, line, first = false, dropAt, relay = false } = {}) {
  const between = (lo, hi) => lo + (hi - lo) * random()
  const roll = random()
  const mood = line?.mood ?? 'reunion'
  // Decode the stress on the same clock as the caption. Small timing
  // changes between phrases are repeatable, even when scrubbing backwards.
  const emphasis = 4500 + (line?.emphasis ?? 180)
  const options = {
    reunion: roll < .43 ? 'single' : roll < .50 ? 'slow' : roll < .75 ? 'half' : roll < .86 ? 'double' : 'still',
    longing: roll < .74 ? 'slow' : 'still',
    hesitation: roll < .65 ? 'half' : 'double',
    concern: roll < .57 ? 'still' : 'double',
    farewell: roll < .6 ? 'single' : 'half',
  }
  const requested = kind ?? (first ? 'single' : options[mood])
  // A broken link holds the last received pose. Don't strand a lid midway.
  const blink = dropAt < 4230 ? 'still' : requested
  const beats = []
  function add(start, close, rest, lift, half = false) {
    beats.push({ start, shut: start + close, release: start + close + rest, end: start + close + rest + lift, half })
  }
  if (blink === 'single') {
    const start = between(3700, 3770)
    const close = between(47, 51)
    const rest = between(23, 26)
    add(start, close, rest, between(166, 178) - close - rest)
  } else if (blink === 'slow') {
    add(between(3700, 3770), between(65, 86), between(28, 48), between(135, 173))
  } else if (blink === 'half') {
    add(between(2905, 2920), between(45, 52), between(8, 17), between(84, 96), true)
  } else if (blink === 'double') {
    add(between(3692, 3700), between(47, 51), 23, between(94, 100))
    add(beats[0].end + between(64, 78), between(42, 47), 21, between(84, 92))
  }

  // The first greeting retains the left-to-right search. Some later visits
  // approach from the opposite side. Vary the height and length of each stop.
  const reverse = !first && random() < .34
  const sign = reverse ? -1 : 1
  const firstX = 20 + sign * between(9, 15)
  const firstY = between(6, 10)
  const nearX = 20 - sign * between(38, 46)
  const nearY = between(6, 12)
  const farX = 20 + sign * between(17, 21)
  const farY = between(-16, -12)
  const lead = between(2640, 2710)
  const turn = between(3210, 3270)
  const urgent = mood === 'concern'
  const returnAt = urgent ? between(4110, 4130) : between(4110, 4185)
  const correction = between(2.2, 4.1)
  const gaze = [
    [0, firstX, 30], [1440, firstX, 30], [2430, firstX, firstY],
    [lead, firstX, firstY], [lead + 112, nearX - sign * 2.1, nearY - 1],
    [lead + 181, nearX, nearY], [turn, nearX, nearY],
    [turn + 125, farX + sign * 2.5, farY - 1], [turn + 202, farX, farY],
    [returnAt, farX, farY], [returnAt + (urgent ? 77 : 119), 20 - sign * correction, -4.5],
    [returnAt + (urgent ? 132 : 194), 20 + sign * .65, -6.4], [4500, 20, -6], [5120, 20, -6],
  ]
  // Ballistic jumps with a much slower residual drift, not continuous noise.
  // Keep the two irises registered throughout the one-second relay.
  function glance(time, dx, dy, hold) {
    gaze.push([time, 20, -6], [time + 47, 20 + dx, -6 + dy],
      [time + hold, 20 + dx * .8, -6 + dy * .73], [time + hold + 61, 20, -6])
  }
  // Lid cues are [time, destination pose, fraction, source pose, easing].
  // Pose numbers identify the existing hand-drawn frames in signal-eye.mjs.
  const rest = 4500, raised = 3470, wide = 4750, soft = 6030, smile = 6480, half = 7560, shut = 0
  const lids = []
  const pupil = [[0,1.08], [2340,1.08], [3420,1], [4380,1]]
  const wet = [[0,.1,-76], [2220,.12,-68], [3160,.34,-42], [4390,.31,-32]]
  const interrupted = dropAt !== undefined
  const shift = Math.round((emphasis - 4800) * .38)
  const linger = mood === 'farewell'
  const slow = mood === 'longing'
  const avert = mood === 'hesitation'
  if (urgent) pupil.push([4680,.8], [emphasis,.74], [Math.max(5370,emphasis+200),.86], [6260,.78], [7050,.94])
  else if (slow) pupil.push([4870,1.09], [emphasis,1.15], [6060,1.04], [6910,1.13])
  else if (avert) pupil.push([4810,.92], [emphasis,1], [Math.max(5860,emphasis+300),.85], [6740,1.07])
  else if (linger) pupil.push([4850,1.07], [emphasis,1.11], [6730,.97], [7330,1.16])
  else pupil.push([4650,1.13], [4900,.96], [5410,1.06], [6320,1.1], [7210,1.02])
  pupil.push([7910,1], [9000,1])
  wet.push([4770,.53,-12], [5320,slow ? .9 : .7,10], [5690,.76,22])
  if (slow || linger) {
    wet.push([5950,.97,38], [6140,.72,33], [6450,.96,49], [6820,.81,58],
      [linger ? 7320 : 7040,.98,linger ? 12 : 47])
  } else wet.push([6200,urgent ? .48 : .88,41], [6830,.66,56])
  wet.push([7680,.12,62], [9000,.1,62])

  if (interrupted) {
    // The loss effect holds the received lid pose. No late blink, look
    // away or farewell can compete with the interrupted transmission.
    glance(5280, sign * 1.4, -.7, 301)
  } else if (avert) {
    const t = relay ? 6480 : emphasis + 90
    const back = t + (relay ? 440 : 870)
    gaze.push([t,20,-6], [t+112,20-sign*38,9], [t+210,20-sign*35,8],
      [back,20-sign*33,7], [back+128,20+sign*2,-7], [back+216,20,-6])
    const down = relay ? 6020 : t+180
    const up = relay ? 6560 : back+185
    if (!relay) lids.push([4500,rest], [4870,raised], [t,rest])
    lids.push([down,half,.44,rest], [up-200,half,.39,rest], [up,raised],
      [7160,soft], [7310,soft,1,rest,'ease-in'])
  } else if (urgent) {
    if (!relay) {
      const t = Math.max(5200 + shift, emphasis + 60)
      gaze.push([t,20,-6], [t+72,20+sign*19,-12], [t+295,20+sign*16,-10],
        [t+381,20-sign*1.6,-5.5], [t+475,20,-6])
      lids.push([4500,rest], [4660,wide], [5190,wide,.74,rest], [t+115,wide], [Math.max(5820,t+300),raised])
    }
    glance(6510,-sign*3.2,-1,175)
    lids.push([relay ? 6110 : 6320,wide,.9,soft], [6870,wide,.71,soft],
      [7270,raised,1,rest,'ease-in'])
  } else if (slow) {
    // A slow search blink is followed by sustained eye contact. Keep the
    // wet edge alive while the iris holds, then soften the upper lid.
    if (!relay) {
      glance(5350,sign*.85,.4,372)
      lids.push([4500,rest], [4950,raised], [5540,soft], [6020+shift,smile,.64,soft])
    }
    const drift = relay ? 6420 : 6080
    gaze.push([drift,20,-6], [drift+210,20+sign*2.2,-1.2], [drift+360,20+sign*1.8,-1.5],
      [drift+565,20,-6])
    lids.push([relay ? 6230 : 6540,half,.29,smile], [7190,smile,.82,soft],
      [7310,smile,.82,soft,'ease-in'])
  } else if (linger) {
    if (!relay) {
      glance(5310,sign*1.25,-.56,338)
      lids.push([4500,rest], [4820,wide,.62,rest], [5510,raised])
    }
    // Start to leave, catch the viewer again, then finish the close.
    lids.push([relay ? 5940 : 6150,soft], [relay ? 6120 : 6660,smile,.8,soft],
      [relay ? 6400 : 6950,half,.86,smile], [relay ? 6540 : 7050,half,.86,smile], [7290,soft], [7510,soft,1,rest,'ease-in'],
      [7760,half,1,rest,'ease-out'], [8080,shut])
    gaze.push([6680,20,-6], [6830,20+sign*4,1.5], [7020,20+sign*4,2],
      [7180,20-sign*.7,-6.4], [7300,20,-6])
  } else {
    if (!relay) {
      glance(between(5190,5290), sign*between(1.2,2.2), between(-1.2,-.6), 415)
      glance(between(5940,6080), -sign*between(.85,1.75), between(.4,1.1), between(150,240))
    }
    glance(between(6520,6720), -sign*between(.9,1.7), between(-.75,.75), between(170,290))
    // A small release of the cheek between the two ends of the smile.
    lids.push([6480,smile], [6520,smile], [6740,soft,.095,smile], [7170,smile], [7270,smile,1,rest,'ease-in'])
  }
  if (relay && !interrupted && mood !== 'reunion') lids.unshift([5760,rest])
  if (lids.length && !linger) lids.push([7560,half,1,rest,'ease-out'], [7910,shut])
  gaze.push([7580,20,-6], [9000,20,-6])
  return { mood, blink, beats, gaze, lids, pupil, wet, opening: between(1390,1455), smile: between(6015,6045) }
}

export const lidAnimation = /^prts-eye-(open|lower|shade|lash|highlight|lashes|crease|corner|fold|wet|contour|sheen|bristles|flicks|moisture)$/
const gazeAnimation = /^prts-eye-(lag|adjust|film|ripple|focus|window|depth|visitor)$/

// Outside these windows the first or last pose is held, or the artwork
// is transparent. Leave a margin around the authored CSS cues and blinks.
const motionWindows = {
  echo: [4550, 5400], bloom: [4550, 5450], trace: [4350, 5100],
  diamond: [4300, 6550], glow: [4300, 7950], glint: [4300, 7600],
  star: [4200, 7950], visitor: [4500, 7700], adjust: [2300, 7950],
  focus: [1400, 7650], window: [1400, 7650], depth: [1300, 7650],
  lag: [0, 3700], trail: [0, 3700],
}

// Trim only the time spent sampling constant poses. iterationStart keeps
// the original offsets, easing and wall-clock time, even when seeking.
// Do this after extending a caption or freezing a disconnected gaze.
export function trimEyeMotion(animations, extra) {
  for (const { animationName: name, effect } of animations) {
    if (!name) continue
    // The rear lid holds its opening pose for the first 55% of the cut.
    // Backwards fill supplies that pose until the startled lift begins.
    if (name === 'prts-amiya-lid' || name === 'prts-amiya-fan') {
      const { delay, duration } = effect.getTiming()
      effect.updateTiming({ delay: delay + duration * .55, iterationStart: .55, iterations: .45 })
      continue
    }
    let span
    if (lidAnimation.test(name)) span = [name === 'prts-eye-lash' ? 650 : 1350, 7950]
    else if (name === 'prts-lash-light') span = [1600, 7950]
    else if (name.startsWith('prts-eye-')) span = motionWindows[name.slice(9)]
    // Only the two stale copies and their aperture can stop after the search.
    if (name === 'prts-eye-focus' && effect.target?.matches('[data-prts-eye-delayed], [data-prts-trail-guard]')) {
      span = [2400, 3700]
    }
    if (!span) continue
    const { delay, duration, iterations, fill } = effect.getTiming()
    const [start, stop] = span
    const end = Math.min(duration * iterations, stop + (stop > 6400 ? extra : 0))
    if (start >= end || (!start && end === duration * iterations)) continue
    effect.updateTiming({
      delay: delay + start, iterationStart: start / duration, iterations: (end - start) / duration,
      fill: name === 'prts-eye-lag' && iterations === 1 ? 'both' : fill,
    })
  }
}

export function applyEyeMotion(eye, plan, animations = eye?.getAnimations?.({ subtree: true })) {
  if (!animations) return
  const pending = []
  // The lash casts two shadows and the wet edge also clips the ripple.
  // Each copy uses the same authored path and the same blink clock.
  const paths = new Map()
  for (const { animationName, effect } of animations) {
    // Reading resolved keyframes also resolves SVG URLs on untouched tracks
    // such as the two scan masks. Only read tracks we actually rewrite.
    if (!lidAnimation.test(animationName) && !gazeAnimation.test(animationName)) continue
    if (!effect?.getKeyframes || !effect.setKeyframes) continue
    const name = animationName.slice(9)
    const duration = effect.getTiming().duration
    if (duration !== 9000) continue
    const shared = paths.get(name)
    if (shared) {
      pending.push([effect, ...shared])
      continue
    }
    // Read each path once, before any writes. Reading back a CSS path after
    // changing another track can make the browser resolve styles again.
    const original = effect.getKeyframes()
    if (name === 'lag') {
      // Let the two stale reads build up as the iris moves away. Retire
      // them as the 112 ms copy catches up, before the next lid movement.
      // Explicitly hide both SVG copies between slips. With opacity alone,
      // browsers can keep compositing every animated part of both irises.
      const lag = (ms, opacity) => ({
        offset: ms / duration, opacity, visibility: opacity ? 'visible' : 'hidden', easing: 'step-end',
      })
      const frames = [lag(0, 0)]
      for (const index of [3, 6]) {
        const [start] = plan.gaze[index]
        const [arrival] = plan.gaze[index + 1]
        const stop = plan.beats.find(beat => beat.start > start)?.start ?? duration
        for (const [ms, opacity] of [[start + 14, .4], [start + 42, .82],
          [arrival + 16, .52], [Math.min(arrival + 100, stop), 0]]) {
          frames.push(lag(ms, opacity))
        }
      }
      frames.push(lag(duration, 0))
      pending.push([effect, frames, original])
      continue
    }
    if (name === 'adjust' || name === 'film' || name === 'ripple') {
      const cues = name === 'adjust' ? plan.pupil : plan.wet
      const frames = cues.map(([ms, value, x]) => ({
        offset: ms / duration, easing: 'ease-in-out',
        ...(name === 'adjust' ? { transform: `scale(${value})` } :
          name === 'film' ? { opacity: value } : { transform: `translateX(${x}px)`, opacity: value }),
      }))
      pending.push([effect, frames, original])
      continue
    }
    if (['focus', 'window', 'depth', 'visitor'].includes(name)) {
      const delay = name === 'depth' ? 22 : name === 'window' ? 12 : 0
      // Keep the painted glass and the refracted light on opposite sides
      // of the iris. Preserve the original opacity envelopes separately.
      const scale = name === 'depth' ? -.145 : name === 'window' ? .20 : name === 'visitor' ? .70 : 1
      const frames = plan.gaze.map(([t, x, y]) => {
        const px = name === 'focus' ? x : (x - 20) * scale
        const py = name === 'focus' ? y : (y + 6) * scale
        return { offset: t === 0 ? 0 : Math.min(1, (t + delay) / duration),
          transform: `translate(${px.toFixed(2)}px,${py.toFixed(2)}px)`, easing: 'cubic-bezier(.22,.04,.24,1)' }
      })
      for (const { offset, opacity, easing } of original) {
        if (opacity !== undefined) frames.push({ offset, opacity, easing })
      }
      pending.push([effect, frames, original])
      continue
    }
    if (!original[0]?.d) continue
    // Reuse the authored closed, half-closed and raised poses for every
    // path, including the aperture, both shadows and the wet lower rim.
    const pose = ms => original.find(f => Math.abs(f.offset * duration - ms) < 1)
    const closed = pose(0), partial = pose(7560), high = pose(3470), searching = pose(2850)
    if (!closed?.d || !partial?.d || !high?.d || !searching?.d) return
    // All contours are generated from identical cubic command sequences.
    // Mix the same pair of poses for ink, shading, tear film and mask once
    // at mount. The browser handles every intervening display frame.
    const profiles = plan.lids
    const frames = original.filter(f => !profiles.length ||
      f.offset * duration < profiles[0][0] - 1 || f.offset === 1).map(frame => {
      const ms = frame.offset * duration
      if (Math.abs(ms - 1380) < 1) return { ...frame, offset: plan.opening / duration }
      if (Math.abs(ms - 6030) < 1) return { ...frame, offset: plan.smile / duration }
      return { ...frame }
    })
    const number = /-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi
    function addPose([time, to, fraction = 1, from, easing = 'ease-in-out']) {
      const end = pose(to)
      if (!end?.d) return false
      const next = { ...end, offset: time / duration, easing }
      if (fraction !== 1) {
        const start = pose(from)
        if (!start?.d) return false
        const coords = start.d.match(number)
        let i = 0
        const mix = (a,b) => Number(a) + (b - a) * fraction
        next.d = end.d.replace(number, v => mix(coords[i++],v).toFixed(2))
        if (i !== coords.length) return false
        const alpha = name === 'fold' ? 'strokeOpacity' : 'fillOpacity'
        if (end[alpha] !== undefined) next[alpha] = mix(start[alpha], end[alpha])
      }
      frames.push(next)
      return true
    }
    for (const cue of profiles) if (!addPose(cue)) return
    // Follow the vertical search a few milliseconds behind the iris.
    // Both stops settle before a blink can begin.
    for (const [anchor, index] of [[2850,5], [3470,8]]) {
      const stop = plan.gaze[index]
      const arrival = Math.min(anchor + 24, stop[0] + 13)
      const base = pose(anchor)
      frames.find(f => f.offset === base.offset).offset = arrival / duration
      const amount = anchor === 2850 ? (stop[2] - 6) / 72 : (-stop[2] - 12) / 28
      if (amount > 0 && !addPose([arrival+21, anchor === 2850 ? 7560 : 4750, amount, anchor])) return
    }
    for (const { start, shut, release, end, half } of plan.beats) {
      const up = half ? searching : high
      const down = half ? partial : closed
      // A tuft is two cubics (M C C Z). Keep both roots and their first
      // controls on the lid clock. Only the tip and its two handles bend.
      const fan = name === 'lashes'
      const flex = (pose, dy) => {
        let i = 0, rootX = 0
        const d = pose.d.replace(number, value => {
          const coordinate = i++ % 14
          if (coordinate === 0) rootX = Number(value)
          if (coordinate !== 5 && coordinate !== 7 && coordinate !== 9) return value
          const lift = dy * (coordinate === 7 ? 1 : .66) * Math.min(1, rootX / 380)
          return (Number(value) + lift).toFixed(2)
        })
        return { ...pose, d }
      }
      const strength = half ? .36 : Math.min(1, 50 / (shut - start))
      const key = (pose, ms, easing) => frames.push({ ...pose, offset: ms / duration, easing })
      key(up, start, 'cubic-bezier(.33,.02,.63,1)')
      if (fan) {
        key(flex(down, -9.5 * strength), shut, 'ease-out')
        if (release - shut > 18) key(flex(down, 1.4 * strength), shut + 14, 'ease-in-out')
      } else key(down, shut, 'linear')
      key(down, release, 'cubic-bezier(.2,.05,.21,1)')
      if (fan) {
        key(flex(up, 4.8 * strength), end, 'ease-out')
        // A half blink may end only a few ms before the next fixation.
        // Never insert a second search pose after the eye has turned.
        const settle = half ? Math.min(34, 3090 - end) : 34
        if (settle > 20) key(flex(up, -1.7 * strength), end + 16, 'ease-in-out')
        key(up, end + settle, up.easing)
      } else key(up, end, up.easing)
    }
    paths.set(name, [frames, original])
    pending.push([effect, frames, original])
  }
  // Engines with partial SVG keyframe support can reject a path. In that
  // case restore the authored animations together and keep the scene alive.
  const applied = []
  try {
    for (const [effect, frames, original] of pending) {
      applied.push([effect, original])
      frames.sort((a, b) => a.offset - b.offset)
      // Keep both ends of a hold for seeking. Skip contour interpolation
      // only when neither the geometry nor its paint changes.
      if (frames[0]?.d) {
        for (let i = 1; i < frames.length; i++) {
          const prev = frames[i - 1], next = frames[i]
          if (prev.d === next.d && prev.fillOpacity === next.fillOpacity &&
            prev.strokeOpacity === next.strokeOpacity) prev.easing = 'step-end'
        }
      }
      effect.setKeyframes(frames)
    }
    // Keep the fallback direction and damage schedule if any track failed.
    eye.toggleAttribute?.('data-prts-reverse-search', plan.gaze[0][1] < 20)
    return plan.beats
  } catch {
    for (const [effect, original] of applied.reverse()) {
      try { effect.setKeyframes(original) } catch {}
    }
  }
}
