// Draw in the 640 × 300 coordinates of signal-eye.js. Apply the inclination
// only to the lids. The pupil, diamond and corneal reflections stay upright.
const slope = -Math.tan(5 * Math.PI / 180)
const innerX = 93
const outerX = 520
const middle = (innerX + outerX) / 2
const round = n => Math.round(n * 100) / 100
const point = ([x, y], dx = 0, dy = 0) =>
  `${round(x + dx)} ${round(y + dy + (x + dx - middle) * slope)}`

// Sample a cubic lid to keep the lash roots and highlights on its edge.
function at(curve, t) {
  const u = 1 - t
  return [0, 1].map(i => u ** 3 * curve[0][i] + 3 * u ** 2 * t * curve[1][i]
    + 3 * u * t ** 2 * curve[2][i] + t ** 3 * curve[3][i])
}

// Split without changing the arc on either side of the join.
function split([a, b, c, d], t) {
  const lerp = (p, q) => p.map((v, i) => v + (q[i] - v) * t)
  const ab = lerp(a, b), bc = lerp(b, c), cd = lerp(c, d)
  const left = lerp(ab, bc), right = lerp(bc, cd)
  return [a, ab, left, lerp(left, right), right, cd, d]
}

// Turn just the nose-side end of each lid around the tear lake. Blend
// back to the same uninterrupted arc on both sides of a closed blink.
function lidEdge(curve, open, upper) {
  const points = split(curve, .09)
  const [x, y] = curve[0]
  const [cx, cy] = points[1]
  points[1] = [cx + (x - cx) * open, cy + (y + (upper ? -3 : 3.4) - cy) * open]
  if (!upper) {
    points[2][1] -= 3.7 * open
    points.reverse()
  }
  const [, b, c, d, e, f, g] = points.map(p => point(p))
  return `C${b} ${c} ${d} C${e} ${f} ${g}`
}

// Follow a section of a lid with a tapered brush. Keep the same command
// sequence in each pose so the paint can move with the underlying curve.
function brush(curve, a, b, y1, y2, weight, belly = .5) {
  const A = at(curve, a), B = at(curve, b)
  const P = at(curve, a + (b - a) * belly)
  const M = P.map((v, i) => 2 * v - (A[i] + B[i]) / 2)
  return `M${point(A, 0, y1)} Q${point(M, 0, (y1 + y2) / 2 - weight)} ${point(B, 0, y2)} Q${point(M, 0, (y1 + y2) / 2 + weight)} ${point(A, 0, y1)}Z`
}

// The two fans are drawn in lid coordinates. Each row gives the root along
// the curve, reach, rise, root width, drop at closure and amount of curl.
// Group the leading and trailing hairs into locks with unequal gaps.
const priestessFan = [
  [.298,  8, 22,  1.3,  6, .51],
  [.403,  13, 30,  4, 11, .51], [.416,  10, 26, 1.6,  8, .62],
  [.507, 19, 30,  2.5, 14, .59], [.534, 27, 37, 11, 19, .51],
  [.55, 28, 32,  3, 13, .48],
  [.619, 36, 34,  2.8, 20, .63], [.644, 53, 43, 20, 29, .61],
  [.664, 55, 37,  6, 21, .42], [.703, 42, 30,  2.4, 16, .47],
  [.768, 59, 33, 6, 25, .51], [.788, 72, 40, 24, 28, .62],
  [.8, 72, 29,  5, 18, .49],
  [.844, 59, 20,  2.7, 19, .62], [.887, 78, 19, 19, 20, .58],
  [.911, 74, 14,  4, 15, .46],
]
const amiyaFan = [
  [.279,-4, 20,  1.4,  7, .52], [.347, -4, 27,  3,  9, .45],
  [.359, 1, 23,  1.6,  6, .52],
  [.442, 8, 30, 6, 14, .42], [.46, 11, 26,  2.2, 10, .41],
  [.534, 14, 27,  2.4, 13, .38], [.563, 18, 35, 10, 16, .53],
  [.573, 22, 28,  4, 10, .53],
  [.692, 31, 39, 13, 19, .52], [.706, 35, 35,  5, 15, .44],
  [.747, 26, 29,  2.1, 12, .47],
  [.81, 36, 32,  4, 15, .49], [.832, 48, 34, 17, 18, .58],
  [.856, 46, 25,  4, 13, .63], [.921, 46, 20,  6,  9, .55],
]

function fanPath(top, open, smile, relay, bend) {
  const fan = relay ? amiyaFan : priestessFan
  return fan.map(([t, reach, rise, width, fall, curl]) => {
    const root = at(top, t)
    const spread = Math.max(0, (t - .55) / .45) * smile
    const x = reach * (.58 + .42 * open) + 5 * spread
    const y = fall * (1 - open) - (rise + 6 * spread) * open
    const start = -2 - open * (t > .4 ? 10 : 6)
    const span = width * (.71 + .29 * open)
    const tip = bend * (.56 + .44 * width / 27)
    const a = (u, v, w = 0, flex = 0) => point(root, x * u + span * w, start + (y - start) * v + tip * flex)
    // Cubic on both edges. Keep the roots inside the heavy band of ink.
    return `M${a(0,0,-.87)} C${a(.33,.165,-.61)} ${a(.85,1-curl*.9,-.114,.62)} ${a(1,1,0,1)}
      C${a(.87,1-curl*.9,.05,.68)} ${a(.59,.11,.72)} ${a(0,0,.83)}Z`
  }).join('')
}

function lidInk(top, bottom, topEdge, open, flutter = 0, smile = 0, relay = false, bend = 0) {
  const mix = (shut, wide) => shut + (wide - shut) * open
  const p = (t, x = 0, y = 0) => point(at(top, t), x, y)
  const q = (t, x = 0, y = 0) => point(at(bottom, t), x, y)
  const ink = (a, b, start, end, width) => brush(top, a, b, start, end, width)
  const rim = (a, b, start, end, width) => brush(bottom, a, b, start, end, width)
  const weight = mix(11.5, relay ? 18.5 : 22.5) + flutter * 2.3
  const wing = relay ? .52 : .89
  const tail = (x, y, shut) => p(1, x * wing * mix(.68, 1), mix(shut, y * wing - smile * 5))
  // A split, tapered tip and a short notch in the return stroke.
  const lash = `${topEdge}
    C${tail(18,0,1)} ${tail(39,-8,0)} ${tail(57,-41,-8)}
    Q${tail(44,-26,-6)} ${tail(25,-24,-6)}
    Q${tail(37,-27,-10)} ${tail(43,-39,-14)}
    C${tail(20,-22,-11)} ${p(.95,5,-weight*.60)} ${p(.89,0,-weight*.86)}
    Q${p(.923,2,-weight*.7)} ${p(.935,5,-weight*1.08)}
    C${p(.885,2,-weight*.62)} ${p(.832,0,-weight*1.05)} ${p(.754,0,-weight*1.12)}
    C${p(.657,0,-weight*1.15)} ${p(.54,0,-weight*1.08)} ${p(.456,0,-weight*.9)}
    Q${p(.275,-4,-weight*.91)} ${p(.156,0,-weight*.39)}
    C${p(.09,0,-weight*.29)} ${p(.04 * (1 - open),-.3 * open,-4 * open)} ${p(0)}Z`
  const lashes = fanPath(top, open, smile, relay, bend)
  // Broken pools of colour leave dark gaps between lit clumps.
  const highlight = ink(.067,.237,-.55,-5,1.7) + ink(.112,.345,-4,mix(-6,-11),3.2)
    + ink(.265,.391,mix(-4,-10),mix(-6,-13),1.4)
    + ink(.431,.558,mix(-5,-11),mix(-4,-8),1.1)
    + ink(.59,.67,mix(-6,-16),mix(-5,-13),2.7)
    + ink(.691,.74,mix(-6,-13),mix(-4,-9),1.6)
    + ink(.8,.98,mix(-6,-13),-5,2.7)
    + ink(.459,.547,mix(-7,-18),mix(-6,-16),2.62)
    + ink(.692,.775,mix(-7,-17),mix(-4,-11),2.85)
    + ink(.782,.848,mix(-7,-17),mix(-6,-14),1.6)
    + ink(.11,.182,-1,-2,1.8)
    + `M${p(.93,0,-8)} Q${tail(28,-10,-6)} ${tail(47,-28,-7)} Q${tail(30,-6,-3)} ${p(.93,0,-8)}Z`
  const sheen = ink(.074,.21,-1,-4,1.05) + ink(.195,.276,-5,-7,1.6)
    + ink(.265,.293,-8,-8,1.12) + ink(.346,.566,-1,-1,1.23)
    + ink(.58,.655,-1,-1,1.26) + ink(.606,.645,mix(-6,-16),mix(-6,-15),2.1)
    + ink(.651,.665,mix(-6,-15),mix(-5,-13),1.3) + ink(.744,.904,-1,-1,.8)
    + ink(.847,.897,mix(-6,-13),mix(-4,-9),1.35)
    + ink(.51,.578,mix(-8,-19),mix(-5,-14),1.6)
    + ink(.68,.74,mix(-7,-19),mix(-5,-14),1.02)
    + ink(.773,.85,mix(-6,-14),mix(-5,-11),.97)
    + `M${p(.902,0,-5)} Q${tail(11,-6,-4)} ${tail(24,-13,-5)} Q${tail(12,-3,-2)} ${p(.902,0,-5)}Z`
  const bristles = ink(.075,.286,-4,mix(-6,-16),1.64) + ink(.191,.395,-8,mix(-9,-19),1.45)
    + ink(.381,.543,mix(-6,-16),mix(-10,-24),.98) + ink(.67,.803,mix(-10,-22),mix(-8,-25),2.3)
    + ink(.74,.906,mix(-7,-21),mix(-8,-18),1.1)
    + `M${p(.887,0,-4)} Q${tail(13,1,3)} ${tail(49,-10,6)} Q${tail(15,7,8)} ${p(.887,0,-4)}Z`
  const crease = `M${p(.086,0,mix(-7,-15))}
    C${p(.209,0,mix(-26,-62))} ${p(.433,0,mix(-26,-48))} ${p(.576,0,mix(-14,-36))}
    C${p(.434,0,mix(-24,-46))} ${p(.214,0,mix(-24,-59))} ${p(.086,0,mix(-7,-15))}Z`
    + ink(.703,.818,mix(-19,-32),mix(-13,-22),.88)
  // Irregular pairs sit on the outside edge of the lower lid. The cheek
  // carries their roots, and turns the ends outward as the eye smiles.
  const lowerFan = relay
    ? [[.65,4,7,1.6],[.735,9,10,2],[.756,10,7,1.5],[.854,14,6,2.4],[.874,15,3,1.9]]
    : [[.675,7,8,1.7],[.75,16,12,2.45],[.768,17,8,1.25],[.829,20,6,2.1],[.873,27,7,3.5],[.895,21,2,2.2]]
  // Carry the lash root into a tapered wash. Follow the lower lid
  // exactly on the return so no sliver of sclera separates the two.
  const [, , , join, c1, c2] = split(bottom, .86)
  const corner = `M${p(1)} Q${p(.954,0,-2)} ${p(.905,0,-1)}
    C${p(.964)} ${q(.935)} ${point(join)} C${point(c1)} ${point(c2)} ${p(1)}Z`
    + rim(.658,.85,1,1,1.7) + rim(.79,.986,1,0,3.4)
    + lowerFan.map(([t,w,h,k]) => {
      const y = h - 3 * smile, x = w + 2.4 * smile
      return `M${q(t,-k,.3)} Q${q(t,x*.21,y*.96)} ${q(t,x,y)} Q${q(t,x*.36,y*.72)} ${q(t,k,-.86)}Z`
    }).join('')
  const wet = rim(.035,.083,-3.3,-3,1.55) + rim(.073,.14,-2.8,-2.4,1.3) + rim(.092,.21,-1.5,-4.1,.85) + rim(.175,.308,-2,-3,1.48)
    + rim(.376,.485,-1.5,-2.6,.94) + rim(.54,.634,-4,-5.5,1.5)
    + rim(.655,.699,-5,-5,2.3) + rim(.715,.845,-4,-6,1.4)
    + rim(.78,.898,-3,-2,1.74) + rim(.908,.963,-1.6,-.2,.96)
  // A shallow transparent meniscus. Tiny bright islands stay joined to
  // the same contour when the cheek rises, even at the end of the smile.
  const moisture = rim(.09,.254,-1,-2.8,2.1) + rim(.238,.485,-1,-3,3.1)
    + rim(.411,.715,-2,-6.2,4.7) + rim(.635,.948,-5,-1.5,3.6)
    + rim(.173,.201,-4,-5,2.8) + rim(.616,.673,-8,-7.5,3.55)
    + rim(.681,.697,-8,-8,1.62) + rim(.818,.857,-5.7,-5,1.83)
  const contour = rim(.09,.225,.5,1,1.3) + rim(.136,.295,4,1,.6)
    + rim(.51,.721,4,2,1.38) + rim(.665,.873,8,3,1.12)
    + rim(.817,.94,7,3,.83)
  const flicks = ink(.081,.186,-4,-8,1.68) + ink(.196,.287,-9,-5,.85)
    + ink(.31,.403,-10,-15,1.26) + ink(.378,.47,-14,-10,1.1)
    + ink(.573,.709,-12,-17,1.8) + ink(.642,.752,-5,-11,1)
    + ink(.761,.906,-9,-13,1.12) + ink(.834,.972,-10,-4,1.44)
  return Object.fromEntries(Object.entries({ lash, lashes, highlight, sheen, bristles, crease, corner, wet, contour, flicks, moisture }).map(([key, path]) => [key, path.replace(/\s+/g, ' ')]))
}

// The relay keeps 91% of the open span. The slightly rounder lid and
// lower outer corner follow the same path commands as the resting gaze.
function amiyaPose(lift = 0, bend = 0) {
  const inner = [106.79, 145.8], outer = [493.46, 153.33]
  const top = [inner, [205, 43.12 - lift * .86], [342, 41.11 - lift * 1.14], outer]
  const bottom = [inner, [216, 239.08], [396, 253.83], outer]
  return paintPose(top, bottom, 1, 0, 0, 0, true, bend)
}

// Every pose uses the same path commands. The browser can interpolate
// between them without a frame callback or a separate mask animation.
export function eyePose({ open = 1, lift = 0, smile = 0, cheek = smile, flutter = 0 } = {}) {
  const mix = (a, b) => a + (b - a) * open
  // The resting lid rises about 2°. Lift the outer corner with the upper
  // lid to reach the 5° gaze, keeping both corners fixed horizontally.
  const inner = [innerX, mix(144, 148)]
  const outer = [outerX, mix(166, 148)]
  // Both lids start on the same shallow arc and separate as the eye opens.
  const lid = (x1, y1, x2, y2) => [inner, [mix(211, x1), mix(182, y1)],
    [mix(394, x2), mix(208, y2)], outer]
  // Leave the inner tear line rounded. The cheek lifts mainly beneath
  // the outer lashes while the inner half of the upper lid relaxes.
  const top = lid(168, 25 - lift + smile * 18, 358, 49 - lift + smile * 7)
  const bottom = lid(189, 228 - cheek * 12, 462 - cheek * 12, 258 - cheek * 54)
  return paintPose(top, bottom, open, flutter, smile, cheek)
}

// Generate the mask, lid shadow, tear line and lashes from one pair of
// curves for each character. Keep the same commands throughout a blink.
function paintPose(top, bottom, open, flutter, smile, cheek, relay = false, bend = 0) {
  const inner = top[0], outer = top[3]
  const topEdge = `M${point(inner)} ${lidEdge(top, open, true)}`
  // Trace only the outer portion of the lower lid. Split the cubic at
  // a fixed parameter so the tapered stroke follows every in-between pose.
  const [, , , joint, b1, b2] = split(bottom, .26)
  const start = point(joint)
  return {
    opacity: { crease: round(.08 + .55 * open), contour: round(.78 * open), wet: round(.88 * open), fold: round(.23 * cheek * open), corner: round(open ** 3) },
    opening: `${topEdge} ${lidEdge(bottom, open, false)}Z`,
    lower: `M${start} C${point(b1)} ${point(b2)} ${point(outer)} C${point(b2, 5, 5)} ${point(b1, -5, 2)} ${start}Z`,
    shade: `M70 10 H550 L${point(outer)} C${point(top[2], 0, 44)} ${point(top[1], 0, 48)} ${point(inner)}Z`,
    ...lidInk(top, bottom, topEdge, open, flutter, smile, relay, bend),
    fold: `M${point(at(bottom, .51), 0, 15)} Q${point(at(bottom, .805), 0, 26)} ${point(at(bottom, .955), 0, 6)}`,

  }
}

export function signalEyeCss() {
  const closed = eyePose({ open: 0 })
  const flutter = eyePose({ open: 0, flutter: 1 })
  const open = eyePose()
  const high = eyePose({ lift: 7 })
  const searching = eyePose({ lift: -5 })
  const recognition = eyePose({ lift: 23 })
  // Let the cheek lead the upper lid into one continuous smile.
  const soften = eyePose({ lift: 5, smile: .25, cheek: .40 })
  const smile = eyePose({ smile: 1 })
  const relay = amiyaPose()
  const startled = amiyaPose(16)
  const catchUp = amiyaPose(16, 3.6)
  const rebound = amiyaPose(16, -1.45)
  // Let the smiling lid meet the resting arc directly, without dropping
  // the cheek first and opening a second gap under the iris.
  const closing = eyePose({ open: .57, smile: 1 })
  const rules = []
  for (const part of Object.keys(open)) {
    if (part === 'opacity') continue
    const name = part === 'opening' ? 'open' : part
    // Each of these paths has only one paint. Fade that paint with the
    // changing contour instead of compositing the whole path separately.
    const paint = part === 'fold' ? 'stroke' : 'fill'
    const path = pose => `path("${pose[part]}")`
    const frame = (times, pose, easing = '', shape = path(pose)) => {
      const opacity = pose.opacity[part]
      const alpha = opacity === undefined ? '' : `${paint}-opacity: ${opacity};`
      const timing = easing ? `animation-timing-function: ${easing};` : ''
      return `${times} { d: ${shape}; ${alpha} ${timing} }`
    }
    // One continuous lift with a soft landing. Keep the rim, lashes and
    // aperture on the same easing so their edges never pull apart.
    rules.push(`@keyframes prts-eye-${name} {
      ${frame(part === 'lash' ? '0%, 7.333%, 10%, 13.333%, 87.889%, 100%' : '0%, 87.889%, 100%', closed)}
      ${part === 'lash' ? frame('8.667%, 11.667%', flutter) : ''}
      ${frame('15.333%', closed, 'cubic-bezier(.25, 0, .27, 1)')}
      ${frame('27%, 29%, 36.556%, 50%', open)}
      ${frame('31.667%, 34.333%', searching)}
      ${frame('38.556%, 46.111%', high)}
      ${frame('52.778%, 56.667%', recognition)}
      ${frame('62%, 64%', high, 'cubic-bezier(.36,0,.68,.57)', `var(--prts-relay-rest, ${path(high)})`)}
      ${frame('67%', soften, 'cubic-bezier(.32,.43,.57,1)')}
      ${frame('72%, 80.778%', smile, 'ease-in')}
      ${frame('84%', closing, 'ease-out')}
    }`)
    // After the relay, return all the way to eye contact before smiling.
    const target = part === 'lash' ? ':is([data-prts-eye-lash],[data-prts-cast-ink])' : part === 'moisture' ? ':is([data-prts-eye-mask],[data-prts-eye-moisture])' : `[data-prts-eye-${part}]`
    rules.push(`[data-prts-signal-relay] ${target} {
      --prts-relay-rest: ${path(open)};
    }`)
    rules.push(`[data-prts-amiya-lid="${part}"] {
      --prts-relay-shape: ${path(relay)};
      --prts-relay-startled: ${path(startled)};
    }`)
  }
  rules.push(`@keyframes prts-amiya-fan {
    0%, 55%, 100% { d: var(--prts-relay-shape); }
    71% { d: path("${catchUp.lashes}"); }
    72.8% { d: path("${rebound.lashes}"); }
    74% { d: var(--prts-relay-startled); }
  }`)
  return rules.join('\n')
}
