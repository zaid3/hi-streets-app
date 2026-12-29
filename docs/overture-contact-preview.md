# Directory contact candidate preview

Overture Places December 2026 release: https://docs.overturemaps.org/getting-data/ . See https://docs.overturemaps.org/attribution/ for licensing/source attribution.

Run `python3 scripts/preview-overture-contacts.py` with the official DuckDB Python package and access to Overture's public S3 data. The read-only action produces a one-day artifact, not directory writes. It never needs Supabase credentials, and does not collect reviews, photos, hygiene ratings or customer records.

Review requirements before any live enrichment:
- Restrict to current, unclaimed directory businesses inside the actual Newham boundary.
- Require a unique normalized business-name match plus corroborating full postcode/street or a distance of no more than 30m; reject ambiguous same-brand branches, closed records and conflicting locations.
- Check each field against original source provenance and applicable license. For regulated health services, use official NHS/CQC or practice pages. No Google Maps scraping.
- Import only missing fields, public business contact channels and commercial addresses; omit private/residential addresses and unconfirmed personal contact details.
- Preserve existing contact data, owner records, registration status and offers.
- Retain Overture release, record ID, source URL/license, match method, retrieved date and audit record; never claim participation from directory data.
- Report read-only candidate and approved field counts separately.
