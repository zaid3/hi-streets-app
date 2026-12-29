import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offerMotion, directoryFocusRadius } from '../src/lib/mapMotion'
import { publicWebsite, websiteLabel } from '../src/lib/businessContact'

test('offer wave is bounded, rests, and repeats without moving the actual point', () => {
  for (let t = 0; t < 10000; t += 13) {
    const motion = offerMotion(t)
    assert.ok(Math.abs(motion.rotation) <= 10)
    assert.ok(motion.lift >= 0 && motion.lift <= 5)
    assert.ok(motion.radius >= 18 && motion.radius <= 35)
    assert.ok(motion.opacity >= 0 && motion.opacity <= 0.65)
  }
  assert.equal(offerMotion(1800).rotation, 0)
  assert.deepEqual(offerMotion(2400), offerMotion(0))
  assert.equal(directoryFocusRadius(-1), 15)
  assert.equal(directoryFocusRadius(1), 23)
})
test('public website links reject unsupported schemes, userinfo and malformed values', () => {
  assert.equal(publicWebsite('example.org'), 'https://example.org/')
  assert.equal(websiteLabel('https://www.example.org/contact'), 'example.org')
  for (const input of ['javascript:alert(1)', 'data:text/html,hello', 'https://user:pass@example.org', 'broken', '', 'bad url']) assert.equal(publicWebsite(input), '')
})
