import assert from 'node:assert/strict'
import test from 'node:test'
import { createSessionElectricity } from '../src/client/session-electricity.js'
import { createSessionResonance, SAND_SHEET } from '../src/client/session-resonance.js'
import { positionSessionPathEffect } from '../src/client/session-path-effect.js'
import { editorDom } from './helpers/dom.mjs'

const geometry = { start: 10, end: 186, baseline: 24, lift: 10 }
const running = { running: true, speed: 1, reduced: false }

function setup(t) {
  const { window, get } = editorDom(t, '<div><svg><g id="line"></g></svg></div>')
  const animations = []
  window.CSS = { supports: (property, value) => property === 'd' && value.startsWith('path(') }
  window.Element.prototype.animate = function(frames, timing) {
    const animation = {
      node: this, frames, timing, playState: 'running', rates: [],
      updatePlaybackRate(rate) { this.rates.push(rate) },
      cancel() { this.playState = 'idle' },
      pause() { this.playState = 'paused' },
      play() { this.playState = 'running' },
    }
    animations.push(animation)
    return animation
  }
  return { line: get('#line'), animations, window, get }
}

test('electric strands form a seamless finite loop, share a highlight path and keep independent gradients', t => {
  const { line, animations, get, window } = setup(t)
  const effect = createSessionElectricity(line, geometry)
  const group = get('[data-prts-session-electricity]')
  const strands = [...group.querySelectorAll('path')]
  assert.equal(strands.length, 3)
  assert.equal(strands[1].getAttribute('stroke'), `url(#${group.querySelector('linearGradient').id})`)
  const another = window.document.createElementNS('http://www.w3.org/2000/svg', 'g')
  line.after(another)
  const second = createSessionElectricity(another, geometry)
  assert.notEqual(another.querySelector('linearGradient').id, group.querySelector('linearGradient').id)
  effect.sync(running)
  assert.equal(animations.length, 3)
  for (const { node, frames, timing } of animations) {
    assert.deepEqual(frames[0], frames.at(-1))
    assert.equal(frames[0].d, `path("${node.getAttribute('d')}")`)
    assert.ok(new Set(frames.map(frame => frame.d)).size > 1)
    assert.ok(frames.every(frame => !/NaN|Infinity/.test(frame.d)))
    assert.equal(timing.iterations, Infinity)
    assert.ok(timing.duration > 0)
  }
  for (const [index, frame] of animations[2].frames.entries()) {
    assert.equal(frame.d, animations[1].frames[index].d)
    assert.ok(frame.opacity >= 0 && frame.opacity <= 1)
    assert.ok(parseFloat(frame.maskSize) > 0)
  }
  const before = group.getAttribute('transform')
  positionSessionPathEffect(line, { ...geometry, end: 230 })
  assert.notEqual(group.getAttribute('transform'), before)
  effect.dispose()
  second.dispose()
  assert.equal(get('[data-prts-session-electricity]'), null)
  assert.ok(animations.every(animation => animation.playState === 'idle'))
})

for (const [mode, create] of [['electric', createSessionElectricity], ['resonance', createSessionResonance]]) {
  test(`${mode} pauses offscreen, resumes at the selected speed and cancels when motion is reduced`, t => {
    const { line, animations, get } = setup(t)
    const effect = create(line, geometry)
    effect.sync({ ...running, running: false })
    assert.equal(animations.length, 0)
    effect.sync(running)
    const count = animations.length
    assert.ok(count > 0)
    effect.sync({ ...running, speed: 1.5, running: false })
    effect.sync({ ...running, speed: 1.5 })
    assert.equal(animations.length, count)
    for (const animation of animations) {
      assert.deepEqual(animation.rates, [1.5])
      assert.equal(animation.playState, 'running')
    }
    if (mode === 'resonance') {
      const grains = get('[data-prts-sand-frames]')
      assert.equal(grains.hidden, false)
      assert.equal(animations[0].frames.length, SAND_SHEET.frames + 1)
      const { frames } = animations[0]
      const rows = Math.ceil(SAND_SHEET.frames / SAND_SHEET.columns)
      assert.equal(grains.style.width, `${SAND_SHEET.columns * 100}%`)
      assert.equal(grains.style.height, `${rows * 100}%`)
      assert.ok(frames.every(frame => frame.easing === 'steps(1, end)' && !('maskPosition' in frame)))
      assert.equal(frames[0].transform, 'translate(0%, 0%)')
      assert.equal(frames[SAND_SHEET.columns].transform, `translate(0%, ${-100 / rows}%)`)
      assert.equal(new Set(frames.map(frame => frame.transform)).size, SAND_SHEET.frames)
      assert.equal(frames.at(-1).transform, frames[0].transform)
      const tile = grains.parentElement
      assert.equal(tile.style.overflow, 'clip')
      assert.equal(tile.parentElement.style.width, '176px')
      effect.setRest(.5)
      assert.equal(tile.style.scale, '1 0.5')
      assert.equal(tile.style.opacity, '0.5')
      assert.equal(get('[data-prts-grain-bed]').style.scale, '')
    }
    effect.sync({ ...running, reduced: true })
    assert.ok(animations.every(animation => animation.playState === 'idle'))
    effect.sync(running)
    assert.equal(animations.length, count * 2)
    effect.dispose()
    assert.ok(animations.every(animation => animation.playState === 'idle'))
    assert.equal(get('[data-prts-session-resonance], [data-prts-session-electricity]'), null)
  })
}

test('unsupported path animation keeps a static arc without creating timers or animations', t => {
  const { window, line, animations, get } = setup(t)
  window.CSS.supports = () => false
  const effect = createSessionElectricity(line)
  effect.sync(running)
  assert.equal(animations.length, 0)
  const group = get('[data-prts-session-electricity]')
  assert.equal(group.getAttribute('display'), 'none')
  positionSessionPathEffect(line, geometry)
  assert.equal(group.hasAttribute('display'), false)
  assert.ok(group.querySelector('path').getAttribute('d').startsWith('M '))
  effect.dispose()
})
