---
title: Profile a data handoff
summary: Check CSV shape and keys or inspect JSON fields
category: Data
tools: node python3
optional: jq
example: node studio.mjs utility data csv records.csv id
technical: minimal-deps batteries-included delivery-quality reproducible-work
keywords: CSV JSON schema data validation duplicate missing identifiers UTF-8
---
1. Keep the original export. Decide which columns must be present, which may be blank, and whether a key must be unique.
2. Run `utility data csv FILE.csv KEY_COLUMN` on a UTF-8 CSV with a header. The report counts malformed rows, empty fields and optional key violations. Quoted and multiline records are supported. Key matches are case-sensitive and use the exact field value. Exit status 1 means a malformed row, missing key or duplicate key was counted.
3. Run `utility data json FILE.json` to list object keys or summarize top-level array member types and field coverage across object rows. This profiles shape without printing values. Check field types, ranges and nested constraints against the project's schema separately.
4. Produce a new cleaned export if needed and run the same check on both files. Verify a known record at the consuming application and reconcile input and output row counts.

For an asset catalog, use the asset ID as a key and verify the imported asset count against the source before sharing the catalog.
