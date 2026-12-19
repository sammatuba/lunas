---
name: facility-data-refresh
description: Capture, validate, build, and receipt official facility data while blocking publication on provenance or quality failures.
---

# Facility data refresh

Use only with an approved app-owned source mapping.

1. Capture every requested official export with `data-foundation capture`; never use mirrors when the official source is available.
2. Inspect headers before changing aliases. Map columns by explicit normalized header name, never ordinal position.
3. Record source URL, retrieval time, license note, file list, and SHA-256 in the source receipt.
4. Run `data-foundation build` with the app mapping. Stop on missing receipt, hash mismatch, conflicting facility IDs, invalid required fields, or unreproducible output hashes.
5. Inspect `quality-report.json`: valid unmapped rows remain published; rejected rows include source row and reason; conflicting duplicates fail rather than being selected.
6. Verify the manifest row equation, artifact hashes, deterministic rerun, and `pmtiles verify` before publication.
7. Save the receipt and manifest paths as evidence. Refuse publication if any provenance or quality gate fails; never waive a failure in prose.
