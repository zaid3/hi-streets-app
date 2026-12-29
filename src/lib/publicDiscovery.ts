import { inNewham } from './newham'

const APPROVED_REGISTRATION_SOURCES = new Set(['owner_registration', 'admin_registration', 'admin_manual', 'manual'])

/** Match the marketplace approval gate. Missing/unknown status fails closed. */
export function isApprovedBusinessListing(row: {
  verification_status?: unknown
  source?: unknown
  is_claimed?: unknown
} | null | undefined): boolean {
  return row?.verification_status === 'verified' &&
    (row.is_claimed === true || APPROVED_REGISTRATION_SOURCES.has(String(row.source ?? '')))
}

const DIRECTORY_SOURCES = new Set(['osm', 'overture'])

/** An imported public directory record is not an approved participant. */
export function isPublicDiscoveryListing(row: { verification_status?: unknown; source?: unknown; is_claimed?: unknown } | null | undefined): boolean {
  return isApprovedBusinessListing(row) || (row?.verification_status === 'unclaimed' && row.is_claimed !== true &&
    (DIRECTORY_SOURCES.has(String(row.source ?? '')) || (row.source == null && row.is_claimed === false)))
}

/** All public map surfaces use this same filtered collection. The legacy RPC did not include source. */
export function publicMapFeatures<T extends { properties?: any; geometry?: any; id?: any }>(features: T[]): T[] {
  const seen = new Set<string>()
  return features.filter(feature => {
    const props = feature?.properties
    const id = typeof props?.id === 'string' ? props.id : typeof feature?.id === 'string' ? feature.id : ''
    const coords = feature?.geometry?.coordinates
    if (!id.trim() || seen.has(id) || typeof props?.name !== 'string' || !props.name.trim() ||
        !isPublicDiscoveryListing(props) || feature?.geometry?.type !== 'Point' ||
        !Array.isArray(coords) || !inNewham(coords[1], coords[0])) return false
    seen.add(id)
    return true
  })
}

// Use original GeoJSON coordinates, not vector-tile coordinates that MapLibre may round.
type OfferMapFeature = { properties?: any; geometry?: any; id?: any }
function originalOfferPoint(feature: OfferMapFeature): [number, number] | null {
  const coords = feature?.geometry?.coordinates
  if (feature?.geometry?.type !== 'Point' || !Array.isArray(coords) ||
      !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return null
  return [coords[0], coords[1]]
}
function offerFeatureId(feature: OfferMapFeature) {
  return String(feature?.properties?.id || feature?.id || '')
}
function offerLocationKey(feature: OfferMapFeature): string | null {
  const point = originalOfferPoint(feature)
  return point ? point.map(value => value.toFixed(6)).join(',') : null
}
function visibleOffer(feature: OfferMapFeature) {
  return feature?.properties?.has_offer === true && isApprovedBusinessListing(feature.properties) &&
    Boolean(offerFeatureId(feature)) && Boolean(offerLocationKey(feature))
}

/** Represent co-located approved offers by one selectable symbol and a count. */
export function offerPinFeatures<T extends OfferMapFeature>(features: T[]): T[] {
  const groups = new Map<string, { feature: T; count: number }>()
  for (const feature of features) {
    if (!visibleOffer(feature)) continue
    const key = offerLocationKey(feature)!
    const group = groups.get(key)
    if (group) group.count += 1
    else groups.set(key, { feature, count: 1 })
  }
  return [...groups.values()].map(({ feature, count }) => ({
    ...feature, properties: { ...feature.properties, offer_count: count },
  }))
}

/** Resolve a rendered marker by stable business ID and original point. */
export function offerChoicesAtLocation(features: OfferMapFeature[], markerId: string) {
  const original = features.find(feature => offerFeatureId(feature) === markerId && visibleOffer(feature))
  const key = original && offerLocationKey(original)
  if (!key) return []
  return features.filter(feature => visibleOffer(feature) && offerLocationKey(feature) === key)
    .map(feature => ({
      id: offerFeatureId(feature),
      name: String(feature.properties?.name || ''),
      coords: originalOfferPoint(feature)!,
    })).sort((a, b) => a.name.localeCompare(b.name))
}
