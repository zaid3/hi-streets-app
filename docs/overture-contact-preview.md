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

## Repeatable exact matching

Export only the public view's existing unclaimed OSM listing ID, name, category, address, coordinates and booleans for missing phone, website and email; aggregate in a CSV column named `listing_keys` as JSON arrays. Keep exports outside source control. Run:

```
python3 scripts/match-overture-contacts.py --overture-zip /private/path/overture-contact-preview.zip --directory-csv /private/path/listing-keys.csv --output /private/path/reviewed-contact-stage.csv
````

The matcher requires the same full postcode, unique normalized name on both sides, within 30 metres, compatible public source licenses, and no conflicting house number. Health businesses, ambiguous matches, shared/premium numbers and potentially personal contact details are excluded. The CSV contains missing-field candidates and source metadata only; it cannot write production data. Stage the reviewed CSV in an RLS-enabled table inaccessible to anon/authenticated users and recheck the live row's ID, name, address, status and missing fields in one audited transaction.

Public directory pages and the map provide Overture source attribution and a link to the license information.
