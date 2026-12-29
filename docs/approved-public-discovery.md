# Public directory and approved offers

Public map pins, search, directory fallback and HiPulse share the same eligibility rules. Sourced public directory entries are visible for discovery without being counted as approved participants. Pending, contested, revoked, rejected, invalid and duplicated listings are hidden. Approved businesses can publish live offers; raw directory records cannot. Ownership claims and moderation records are preserved.

The public interface uses “Public directory” and “Approved business” rather than unclaimed status labels. Data source and limitations remain clear. HiPulse coverage is directory coverage, not business participation, customers, or users.

## Rollout

1. Validate the map RPC migration against representative data, then deploy it.
2. Deploy the `histreets-ai` Edge Function, check approved posts and sourced directory results, and confirm it never exposes owner identifiers.
3. Build and deploy the web app. Exercise map, search, fallback, neutral directory details, approved offers, and privacy/reporting controls.

The legacy map response may omit source; the client accepts an explicitly unclaimed directory row with no claim only from that existing public RPC. The updated server includes explicit source and applies the same gate. The app does not manufacture business details or offers. Real offers must be authorised and expire.

## Super-admin publishing

The new Founder Console Publish offers section can search a genuine directory listing, record the business's permission and approve it for authorised posting, or register a locally based business from its public details. Only super-admin accounts can call the related RPCs. A postcode-centred registration is explicitly approximate. The offer wrapper requires the authorised business, actual title/description, redemption instructions, expiry and a private authorisation reference; applies the existing post safety checks; prevents duplicate current offers; and records an audit event. It does not claim the business or grant ownership. The same location can contain multiple active offers and the map presents an offer chooser.
