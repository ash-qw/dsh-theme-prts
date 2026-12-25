import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { buildRunningOrbit } from '../scripts/session-running-orbit.mjs'
import { JSDOM } from 'jsdom'
import { createRunningMarker, createSessionStatusSignal, sessionStatusSignalMarkup } from '../src/client/session-status-markers.js'

for (const state of ['ongoing', 'warning', 'done']) test('sidebar and settings share the ' + state + ' status signal', () => {
  const dom = new JSDOM('<main></main>')
  const { document } = dom.window
  const sidebar = createSessionStatusSignal(document, state)
  const template = document.createElement('template')
  template.innerHTML = sessionStatusSignalMarkup(state)
  assert.equal(sidebar.outerHTML, template.content.firstElementChild.outerHTML)
  assert.equal(sidebar.dataset.prtsSessionSummarySignal, state)
  assert.equal(sidebar.getAttribute('aria-hidden'), 'true')
  assert.equal(sidebar.namespaceURI, state === 'ongoing' ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xhtml')
  dom.window.close()
})

test('native running SVG and summary signals use the same A and segmented ring', () => {
  const dom = new JSDOM('')
  const { document } = dom.window
  const marker = createRunningMarker(document)
  assert.equal(marker.outerHTML, createSessionStatusSignal(document, 'ongoing').firstElementChild.outerHTML)
  const orbit = marker.querySelector('foreignObject > span[data-prts-running-orbit]')
  assert.equal(orbit.namespaceURI, 'http://www.w3.org/1999/xhtml')
  assert.equal(marker.querySelector(':scope > text').textContent, 'A')
  assert.equal(marker.querySelector('circle').getAttribute('stroke-dasharray'), '4.5 11.208')
  dom.window.close()
})

test('unknown status cannot inject markup', () => {
  const dom = new JSDOM('')
  assert.equal(sessionStatusSignalMarkup('<img src=x onerror=alert(1)>'), '')
  assert.equal(createSessionStatusSignal(dom.window.document, 'unknown'), null)
  dom.window.close()
})

test('running mask loops every quarter turn at 60 fps without timing drift', async () => {
  const mask = sharp(await buildRunningOrbit(), { animated: true })
  const { pages, pageHeight, width, loop, delay } = await mask.metadata()
  assert.deepEqual([pages, pageHeight, width, loop], [36, 48, 48, 0])
  assert.equal(delay.reduce((sum, ms) => sum + ms, 0), 600)
  assert.ok(delay.every(ms => ms === 16 || ms === 17))
  const pixels = await mask.extractChannel('alpha').raw().toBuffer()
  const frames = Array.from({ length: pages }, (_, i) =>
    pixels.subarray(i * width * pageHeight, (i + 1) * width * pageHeight))
  assert.equal(new Set(frames.map(frame => frame.toString('hex'))).size, pages)
})
