#!/usr/bin/env python3
"""Read-only Overture extraction. No Supabase connection or automatic publishing."""
from pathlib import Path
import argparse
import json
import re
from urllib.parse import urlsplit

RELEASE = "2026-12-16.0"
SOURCE = f"s3://overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/*"

def safe_website(value):
    if not isinstance(value, str) or not value.strip() or any(ch.isspace() for ch in value):
        return None
    try:
        url = urlsplit(value if "://" in value else "https://" + value)
        if url.scheme not in ("https", "http") or not url.hostname or "." not in url.hostname or url.username or url.password:
            return None
        return url.geturl()
    except ValueError:
        return None

def business_email(value):
    # Do not collect named personal inboxes; retain only explicitly generic public business addresses.
    return isinstance(value, str) and re.fullmatch(r"(?:info|contact|hello|enquiries|enquiry|sales|reception|office|support|customerservice|admin)@[a-z0-9.-]+\.[a-z]{2,}", value, re.I) is not None

def public_phone(value):
    return isinstance(value, str) and re.fullmatch(r"[+0-9() .-]+", value) is not None and 7 <= len(re.sub(r"\D", "", value)) <= 15

def main():
    import duckdb
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path("artifacts/overture-contact-preview.jsonl"))
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    connection = duckdb.connect()
    connection.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    # Point bounding boxes are sufficient for the read-only regional candidate extraction.
    # Matching against the actual Newham boundary and existing records happens separately.
    result = connection.execute("""
        SELECT id, names.primary AS name, taxonomy.primary AS category,
               confidence, bbox.xmin AS lng, bbox.ymin AS lat,
               phones, websites, emails, CAST(addresses AS JSON) AS addresses,
               CAST(sources AS JSON) AS sources
        FROM read_parquet(?, filename=true, hive_partitioning=1)
        WHERE bbox.xmin BETWEEN -0.030 AND 0.100
          AND bbox.ymin BETWEEN 51.490 AND 51.565
          AND confidence >= 0.85 AND names.primary IS NOT NULL
          AND (operating_status IS NULL OR operating_status = 'open')
          AND (coalesce(array_length(phones), 0) > 0
               OR coalesce(array_length(websites), 0) > 0
               OR coalesce(array_length(emails), 0) > 0
               OR coalesce(array_length(addresses), 0) > 0)
    """, [SOURCE])
    columns = [col[0] for col in result.description]
    stats = {"candidates": 0, "with_phone": 0, "with_website": 0, "with_business_email": 0, "with_address": 0}
    with args.output.open("w", encoding="utf-8") as out:
        while True:
            batch = result.fetchmany(1000)
            if not batch:
                break
            for row in batch:
                item = dict(zip(columns, row))
                item["phones"] = list(dict.fromkeys(v for v in item["phones"] or [] if public_phone(v)))
                item["websites"] = list(dict.fromkeys(v for url in item["websites"] or [] if (v := safe_website(url))))
                item["emails"] = list(dict.fromkeys(v for v in item["emails"] or [] if business_email(v)))
                item["addresses"] = json.loads(item["addresses"] or "[]")
                item["sources"] = json.loads(item["sources"] or "[]")
                item["source_release"] = RELEASE
                item["source_dataset"] = SOURCE
                if not any(item[k] for k in ("phones","websites","emails","addresses")):
                    continue
                stats["candidates"] += 1
                for field, target in (("phones","with_phone"),("websites","with_website"),("emails","with_business_email"),("addresses","with_address")):
                    stats[target] += int(bool(item[field]))
                out.write(json.dumps(item, ensure_ascii=False) + "\n")
    args.output.with_suffix(".summary.json").write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(stats, indent=2))
    if not stats["candidates"]:
        raise SystemExit("No eligible candidates were found; do not apply an empty import.")

if __name__ == "__main__":
    main()
