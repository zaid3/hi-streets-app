import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approvedMapFeatures, isApprovedBusinessListing } from '../src/lib/publicDiscovery'

test('public discovery fails closed for unclaimed, pending, revoked and unknown records', () => {
  for (const verification_status of ['unclaimed','pending','contested','revoked','rejected',undefined]) {
    assert.equal(isApprovedBusinessListing({ verification_status, is_claimed: true, source: 'admin_registration' }), false)
  }
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'osm' }), false)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', is_claimed: 'true' }), false)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'admin_registration' }), true)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'osm', is_claimed: true }), true)
})

test('map rejects out-of-area, invalid and duplicate pins while retaining approved businesses', () => {
  const pin = (id: string, extra: Record<string, unknown> = {}, coordinates = [0.055, 51.534]) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates },
    properties: { id, name: 'Synthetic test business', verification_status: 'verified', source: 'admin_registration', ...extra }
  })
  const features = [pin('approved'), pin('approved'), pin('unclaimed', { verification_status: 'unclaimed' }),
    pin('unknown', { source: undefined }), pin('outside', {}, [0.3, 51.534]), pin('nameless', { name: '' })]
  assert.deepEqual(approvedMapFeatures(features).map(f => f.properties.id), ['approved'])
})
