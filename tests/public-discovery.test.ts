import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicMapFeatures, isApprovedBusinessListing, isPublicDiscoveryListing, offerPinFeatures, offerChoicesAtLocation } from '../src/lib/publicDiscovery'

test('directory coverage cannot be mistaken for approved participation', () => {
  const directory = { verification_status: 'unclaimed', source: 'osm', is_claimed: false }
  assert.equal(isPublicDiscoveryListing(directory), true)
  assert.equal(isApprovedBusinessListing(directory), false)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'osm' }), false)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'admin_registration' }), true)
  assert.equal(isApprovedBusinessListing({ verification_status: 'verified', source: 'osm', is_claimed: true }), true)
  for (const verification_status of ['pending','contested','revoked','rejected',undefined])
    assert.equal(isPublicDiscoveryListing({ verification_status, is_claimed: true, source: 'osm' }), false)
})
test('map preserves sourced directory pins and approved businesses, rejects invalid and duplicate pins', () => {
  const pin = (id: string, extra: Record<string, unknown> = {}, coordinates = [0.055, 51.534]) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates },
    properties: { id, name: 'Synthetic test business', verification_status: 'verified', source: 'admin_registration', ...extra }
  })
  const features = [pin('approved'), pin('approved'), pin('directory', { verification_status: 'unclaimed', source: 'osm' }),
    pin('pending', { verification_status: 'pending' }), pin('unknown', { source: undefined }), pin('outside', {}, [0.3, 51.534]), pin('nameless', { name: '' })]
  assert.deepEqual(publicMapFeatures(features).map(f => f.properties.id), ['approved','directory'])
})

test('co-located approved offers group by original location and remain separately selectable', () => {
  const pin = (id: string, name: string, coordinates: number[], extra: Record<string, unknown> = {}) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates },
    properties: { id, name, verification_status: 'verified', source: 'admin_registration', has_offer: true, ...extra }
  })
  const features = [
    pin('a', 'Aspirant test', [0.0517689,51.5385741]),
    pin('b', 'Zen test', [0.0517689,51.5385741]),
    pin('c', 'Different address', [0.06,51.54]),
    pin('d', 'Directory test', [0.0517689,51.5385741], { verification_status:'unclaimed', source:'osm' }),
    pin('e', 'No offer', [0.0517689,51.5385741], { has_offer:false }),
  ]
  assert.deepEqual(offerPinFeatures(features).map(p => [p.properties.id, (p.properties as any).offer_count]), [['a',2],['c',1]])
  assert.deepEqual(offerChoicesAtLocation(features,'a').map(p=>p.id), ['a','b'])
  assert.deepEqual(offerChoicesAtLocation(features,'b').map(p=>p.id), ['a','b'])
  assert.deepEqual(offerChoicesAtLocation(features,'c').map(p=>p.id), ['c'])
  assert.deepEqual(offerChoicesAtLocation(features,'d'), [])
})
