import test from 'node:test'
import assert from 'node:assert/strict'
import { planEyeMotion, applyEyeMotion, trimEyeMotion } from '../src/client/eye-performance.js'
import { driftPlan } from '../src/client/signal-corruption.js'

const rng = seed => () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296

test('all five variations fit the two pauses in the search and settle at eye contact', () => {
  for (const [kind, count] of Object.entries({ single: 1, slow: 1, half: 1, double: 2, still: 0 })) {
    for (let seed = 0; seed < 256; seed++) {
      const { beats, gaze } = planEyeMotion({ kind, random: rng(seed) })
      assert.equal(beats.length, count)
      let last = kind === 'half' ? 2850 : 3690
      for (const { start, shut, release, end, half } of beats) {
        assert.ok(last < start && start < shut && shut < release && release < end)
        assert.ok(end < (half ? 3090 : 4150))
        assert.ok(shut - start < end - release)
        last = end
      }
      assert.ok(gaze.every(([t], i) => !i || t > gaze[i - 1][0]))
      assert.deepEqual(gaze.find(([t]) => t === 4500), [4500, 20, -6])
    }
  }
})

test('first greeting and interruptions take precedence over random variation', () => {
  for (const value of [0, .55, .8, .94, .99999]) {
    const random = () => value
    const first = planEyeMotion({ first: true, random })
    assert.equal(first.blink, 'single')
    assert.ok(first.gaze[0][1] > 20)
    for (const dropAt of [2900, 3900]) assert.equal(planEyeMotion({ dropAt, random }).beats.length, 0)
    const { gaze } = planEyeMotion({ relay: true, random })
    assert.ok(gaze.filter(([t]) => t >= 4500 && t <= 6400).every(([, x, y]) => x === 20 && y === -6))
    assert.ok(gaze.find(([t]) => t > 6360)[1] === 20)
  }
})

test('untouched SVG scan masks never need resolved keyframes', () => {
  const effect = {
    getTiming: () => ({ duration: 9000 }),
    getKeyframes: () => assert.fail('resolved a static scan track'),
    setKeyframes: () => assert.fail('rewrote a static scan track'),
  }
  const eye = { getAnimations: () => [{ animationName: 'prts-eye-trail', effect }] }
  applyEyeMotion(eye, planEyeMotion({ first: true }))
})

test('the lid and its two cast shadows resolve one contour and retain separate effects', () => {
  const original = [0, 1380, 2850, 3470, 4500, 4750, 6030, 6480, 7560, 9000]
    .map(ms => ({ offset: ms / 9000, d: 'path("M0 0L1 1")' }))
  let reads = 0
  const writes = []
  const tracks = Array.from({ length: 3 }, () => ({
    animationName: 'prts-eye-lash',
    effect: {
      getTiming: () => ({ duration: 9000 }),
      getKeyframes() { reads++; return original },
      setKeyframes(frames) { writes.push(frames) },
    },
  }))
  const plan = planEyeMotion({ first: true })
  assert.equal(applyEyeMotion({}, plan, tracks), plan.beats)
  assert.equal(reads, 1)
  assert.equal(writes.length, 3)
  assert.ok(writes.every(frames => frames === writes[0]))
})

test('the rear lid and lash fan start together at the lift, even with a long caption', () => {
  for (const name of ['prts-amiya-lid', 'prts-amiya-fan', 'prts-amiya-focus']) {
    const timing = { delay: 5360, duration: 1000, iterations: 1, iterationStart: 0, fill: 'both' }
    const effect = { getTiming: () => timing, updateTiming: change => Object.assign(timing, change) }
    trimEyeMotion([{ animationName: name, effect }], 920)
    assert.equal(timing.delay, name === 'prts-amiya-focus' ? 5360 : 5910)
    assert.equal(timing.delay - timing.duration * timing.iterationStart, 5360)
    assert.equal(timing.delay + timing.duration * timing.iterations, 6360)
    assert.equal(timing.fill, 'both')
  }
})

test('sampling windows preserve the original clock, delayed copies and the frozen loss pose', () => {
  for (const extra of [0, 920]) {
    const duration = 9000 + extra
    function track(part, delay = 0, iterations = 1) {
      const timing = { delay, duration, iterations, iterationStart: 0, fill: 'both' }
      const effect = {
        target: { matches: () => delay > 0 },
        getTiming: () => ({ ...timing }),
        updateTiming: change => Object.assign(timing, change),
      }
      trimEyeMotion([{ animationName: 'prts-eye-' + part, effect }], extra)
      const start = timing.delay
      const end = start + duration * timing.iterations
      assert.ok(Math.abs(start - duration * timing.iterationStart - delay) < 1e-6)
      return [start, Math.round(end)]
    }
    const [open, close] = track('open')
    assert.ok(open > 0 && open <= 1380)
    assert.ok(close >= 7911 + extra && close < duration)
    assert.ok(track('lash')[0] < 660)
    assert.ok(track('focus')[1] >= 7580 + extra)
    for (const delay of [64, 112]) {
      const [begin, end] = track('focus', delay)
      assert.ok(begin <= 2640 && end >= 3495 && end < 4000)
    }
    assert.equal(track('focus', 0, 2900 / duration)[1], 2900)
    assert.equal(track('glint', 0, .75)[1], .75 * duration)
    assert.deepEqual(track('bloom', 0, 2900 / duration), [0, 2900])
    assert.deepEqual(track('unrelated'), [0, duration])
  }
})

test('a browser rejecting a keyframe leaves the original scene intact', () => {
  const frames = [{ offset: 0, transform: 'none' }]
  let current = frames
  const base = { getTiming: () => ({ duration: 9000 }), getKeyframes: () => current }
  const eye = { toggleAttribute: () => assert.fail('changed direction after rollback'), getAnimations: () => [
    { animationName: 'prts-eye-focus', effect: { ...base, setKeyframes: f => { current = f } } },
    { animationName: 'prts-eye-depth', effect: { ...base, setKeyframes: () => { throw new Error() } } },
  ] }
  assert.equal(applyEyeMotion(eye, planEyeMotion({ random: () => 0 })), undefined)
  assert.equal(current, frames)
})

test('a damaged edge limits RGB sampling to its rows and keeps the final composite full size', () => {
  for (const seed of [4, 105, 1012, 65737]) {
    const { defs, frames } = driftPlan(9000, 9000, false, seed)
    const filters = [...defs.matchAll(/<filter id="prts-(chroma|drift)-[^"]+"[^>]*>(.*?)<\/filter>/gs)]
    assert.equal(filters.length, 2 * frames.filter(f => f.filter !== 'none').length)
    for (const [, kind, body] of filters) {
      const offsets = [...body.matchAll(/<feOffset x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/g)]
      assert.equal(offsets.length, kind === 'chroma' ? 2 : 3)
      const [, region, encoded] = body.match(/<feImage (.*?) href="data:image\/svg\+xml,([^"]+)"/)
      const [, left, top, width, height] = offsets[0]
      assert.equal(region, offsets[0][0].slice('<feOffset '.length))
      assert.ok(decodeURIComponent(encoded).includes(
        `width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"`))
      for (const [, x, y, w, h] of offsets) {
        assert.ok(w * h > 0 && w * h < 640 * 300 / 2)
        assert.ok(+x <= 0 || +x + +w >= 640)
        assert.ok(+y < 300 && +y + +h > 0)
      }
      assert.match(body, kind === 'chroma' ? /<feComposite in="SourceGraphic" in2="fringe" operator="over"/ : /<feMerge>/)
    }
  }
})

test('a blink interrupts both the missing rows and their colour traces without rerolling later damage', () => {
  for (const kind of ['single', 'slow', 'half', 'double']) {
    for (let seed = 0; seed < 32; seed++) {
      const { beats } = planEyeMotion({ kind, random: rng(seed) })
      const original = driftPlan(9000, 9000, false, seed)
      const adjusted = driftPlan(9000, 9000, false, seed, beats)
      for (const track of ['frames', 'chroma']) {
        const frames = adjusted[track]
        for (let i = 0; i < frames.length - 1; i++) {
          const frame = frames[i], next = frames[i + 1]
          assert.ok(frame.offset < next.offset)
          if (frame.filter === 'none' && !frame.clipPath?.startsWith('url')) continue
          for (const beat of beats) {
            assert.ok(next.offset <= beat.start / 9000 || frame.offset >= beat.release / 9000)
          }
        }
        const later = f => f.offset >= 4500 / 9000
        assert.deepEqual(frames.filter(later), original[track].filter(later))
      }
    }
  }
})

test('everyday blinks are brief and a slow blink is reserved for later visits', () => {
  for (let seed = 0; seed <= 512; seed++) {
    const [beat] = planEyeMotion({ random: rng(seed), first: true }).beats
    const { start, shut, release, end } = beat
    assert.ok(shut - start >= 47 && shut - start <= 51)
    assert.ok(release - shut >= 23 && release - shut <= 26)
    assert.ok(end - start >= 166 && end - start <= 178)
  }
  const random = () => .47
  const slow = planEyeMotion({ random })
  assert.equal(slow.blink, 'slow')
  assert.ok(slow.beats[0].end - slow.beats[0].start > 220)
  assert.equal(planEyeMotion({ random, first: true }).blink, 'single')
  assert.equal(planEyeMotion({ random, dropAt: 3900 }).blink, 'still')
})

import { LINES, DISCONNECT } from '../src/client/signal-lines.js'

test('the five expressions cover all lines, preserve contact, and keep their cues in order', () => {
  const lines = [...LINES, DISCONNECT]
  assert.deepEqual([...new Set(lines.map(l => l.mood))].sort(), ['concern','farewell','hesitation','longing','reunion'])
  for (const line of lines) for (const relay of [false, true]) {
    for (const value of [0, .48, .79, .9999]) {
      const plan = planEyeMotion({ line, relay, random: () => value })
      for (const track of [plan.gaze, plan.pupil, plan.wet, plan.lids]) {
        assert.ok(track.every(([t], i) => t >= 0 && t <= 9000 && (!i || t > track[i-1][0])), line.text)
      }
      assert.deepEqual(plan.gaze.find(([t]) => t === 4500), [4500,20,-6])
      if (relay) assert.ok(plan.gaze.filter(([t]) => t >= 4500 && t < 6390).every(([,x,y]) => x === 20 && y === -6))
      assert.equal(plan.lids.at(-1)[1], 0)
    }
  }
})

test('the interrupted signal cannot run a second farewell or an averted glance', () => {
  for (const line of LINES) for (const dropAt of [2900,3900,5850,7500]) {
    const plan = planEyeMotion({ line, dropAt })
    assert.equal(plan.lids.length, 0)
    assert.ok(plan.gaze.filter(([t]) => t >= 4500).every(([,x]) => Math.abs(x-20) < 2))
    if (dropAt < 4200) assert.equal(plan.blink, 'still')
  }
})

test('specific lines change focus, blink, pupil response and the final close', () => {
  const plans = Object.fromEntries(LINES.map(line => [line.mood,planEyeMotion({ line, random: rng(12) })]))
  assert.equal(plans.longing.blink, 'slow')
  assert.ok(plans.hesitation.gaze.some(([t,x]) => t > 5000 && Math.abs(x - 20) > 30))
  assert.ok(plans.concern.pupil.some(([,s]) => s < .8))
  assert.ok(plans.reunion.pupil.some(([t,s]) => t > 4500 && t < 4800 && s > 1.1))
  assert.ok(plans.farewell.lids.at(-1)[0] > plans.reunion.lids.at(-1)[0])
})

import { eyePose } from '../scripts/signal-eye.mjs'

test('intermediate lid poses blend their fill or stroke alpha with the contour', () => {
  const plan = planEyeMotion({ kind: 'still', random: () => .5 })
  const times = [0, 1380, 2850, 3470, 4500, 4750, 6030, 6480, 7560, 9000]
  for (const [part, alpha] of [['crease', 'fillOpacity'], ['fold', 'strokeOpacity']]) {
    const original = times.map(ms => ({
      offset: ms / 9000, d: 'path("M0 0L1 1")', [alpha]: String(ms / 9000),
    }))
    let result
    const effect = {
      getTiming: () => ({ duration: 9000 }),
      getKeyframes: () => original,
      setKeyframes: frames => { result = frames },
    }
    applyEyeMotion({ getAnimations: () => [{ animationName: 'prts-eye-' + part, effect }] }, plan)
    const [time, to, fraction, from] = plan.lids.find(([, , amount]) => amount > 0 && amount < 1)
    const frame = result.find(f => f.offset === time / 9000)
    assert.ok(Math.abs(frame[alpha] - (from + (to - from) * fraction) / 9000) < 1e-6)
    assert.equal(frame.opacity, undefined)
    // The first two poses share a path but fade the paint. The smile holds
    // the same path and paint from 6480 to 6520 before the cheek relaxes.
    assert.notEqual(result[0].easing, 'step-end')
    assert.equal(result.find(f => f.offset === 6480 / 9000).easing, 'step-end')
    assert.equal(result.find(f => f.offset === 6520 / 9000).easing, 'ease-in-out')
    assert.equal(original.find(f => f.offset === 6480 / 9000).easing, undefined)
  }
})

test('fan roots stay on the authored lid and only the tips settle after contact', () => {
  const open = eyePose(), closed = eyePose({open:0}), raised = eyePose({lift:7})
  const times = [0,1380,2850,3470,4500,4750,6030,6480,7560,9000]
  const coords = path => path.match(/-?[\d.]+/g).map(Number)
  for (const kind of ['single','half','double','slow']) {
    const plan = planEyeMotion({kind, random:()=>.98})
    let result
    const shape = ms => ms===0 ? closed : ms===3470 ? raised : open
    const effect = {getTiming:()=>({duration:9000}),getKeyframes:()=>times.map(ms=>({
      offset:ms/9000, d:'path("'+shape(ms).lashes+'")', easing:'linear'
    })), setKeyframes:frames=>{result=frames}}
    const eye = {getAnimations:()=>[{animationName:'prts-eye-lashes',effect}]}
    assert.equal(applyEyeMotion(eye,plan),plan.beats)
    const sample = t=>coords(result.find(f=>Math.abs(f.offset*9000-t)<.001).d)
    for (const {start,shut,release,end,half} of plan.beats) {
      const a=sample(shut), b=sample(release)
      assert.equal(a.length%14,0)
      for (let i=0;i<a.length;i++) {
        if ([5,7,9].includes(i%14)) assert.ok(a[i]<b[i])
        else assert.equal(a[i],b[i])
      }
      assert.deepEqual(sample(start),sample(Math.min(end+34,half?3090:4150)))
    }
  }
})
