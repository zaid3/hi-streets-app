# Approved public discovery

Public map pins, map search, directory fallback and HiPulse use the same approved dataset. A listing must be verified and claimed or intentionally registered by an owner or admin (matching the marketplace approval gate). Invalid coordinates, duplicated pins, missing identity fields and unapproved records are excluded. Existing claimable-directory and moderation records are preserved.

The application also rejects legacy detail responses and AI results that do not meet the approval rules. Raw imported directory records are not proof of business adoption. HiPulse coverage may fall substantially when unclaimed listings are hidden; this is an expected correction, not a loss of underlying records.

## Rollout

1. Run the migration `20261230000000_approved_map_discovery.sql` against a staging database with representative data and inspect verified, pending and unclaimed rows.
2. Deploy the `histreets-ai` Edge Function. Verify returned business records do not disclose `claimed_by` identifiers. Check that the AI does not return unapproved listings or their posts.
3. Build and deploy the web app. Exercise map, search, fallback, verified business detail, and approved live offers. Confirm claim and admin workflows remain available.
4. The app also filters old RPC payloads as a safety measure. An unclaimed imported directory is intentionally not visible; verified rows missing approval metadata are checked against the existing public business view. Existing public catalogue endpoints are not an access-control boundary for sensitive data and should not contain private information.

No offers or business registrations are seeded by this change. Real offers must be published by an authorised owner or admin and have a valid expiry.
