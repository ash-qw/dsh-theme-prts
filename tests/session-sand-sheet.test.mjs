import test from 'node:test'
import assert from 'node:assert/strict'
import { createSandStrikes } from '../scripts/session-sand-sheet.mjs'

test('airborne grains land under constant gravity before they can respond to a later strike', () => {
  const landing = new Map()
  let overlaps = 0
  let relaunched = 0
  for (const { onset, launches } of createSandStrikes()) {
    if (Math.max(0, ...landing.values()) > onset) overlaps++
    assert.ok(launches.length > 0)
    for (const { grain, duration, speed } of launches) {
      if (landing.has(grain)) {
        assert.ok(landing.get(grain) <= onset)
        relaunched++
      }
      assert.equal(duration, 2 * speed / 200)
      landing.set(grain, onset + duration)
    }
  }
  assert.ok(overlaps > 0)
  assert.ok(relaunched > 0)
  assert.ok(Math.max(...landing.values()) < 15, 'last flight finishes before the loop seam')
})
