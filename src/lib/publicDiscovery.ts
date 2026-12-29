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
