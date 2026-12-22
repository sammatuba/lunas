---
name: facility-data-refresh
description: Capture, validate, build, and receipt official facility data while blocking publication on provenance or quality failures.
---

# Facility data refresh

Use only with an approved app-owned source mapping.

## PhilHealth lists

1. `mise run data:capture --check` reports which lists changed since the published capture. PhilHealth replaces files in place, without renaming them.
2. `mise run data:capture` saves them to `.local/raw/philhealth-accredited-<date>` and extracts `all.csv`. It writes nothing if a list is new, missing, incomplete or has unknown broken characters; fix the extractor, never the output.
3. `mise run data:archive put philhealth-accredited-<date>` backs the capture up to the private R2 bucket and records its hash in `apps/web/data/captures.csv`. `get` restores one.
4. Point the `philhealth-accredited` source in `apps/web/data/build.yml` at the new folder.
5. `mise run data:match`, then review the diff of the crosswalk and the unmatched list. `apps/web/data/reviewed-pairs.csv` holds pairs accepted on their evidence despite different cities.
6. `mise run data:build`, copy `facilities.json` and `manifest.json` from `.local/artifacts-lunas/` to `apps/web/deployed-artifacts/`, then run `apps/web/scripts/build-data-artifacts.py`.
7. `uv run --project packages/data-foundation python apps/web/scripts/find-moved-ids.py main`, where `main` is what the live site was built from. It redirects ids that only changed and prints how many pages appear and disappear.

## Every source

1. Capture every requested official export with `data-foundation capture`; never use mirrors when the official source is available.
2. Inspect headers before changing aliases. Map columns by explicit normalized header name, never ordinal position.
3. Record source URL, retrieval time, license note, file list, and SHA-256 in the source receipt.
4. Run `data-foundation build` with the app mapping. Stop on missing receipt, hash mismatch, conflicting facility IDs, invalid required fields, or unreproducible output hashes.
5. Inspect `quality-report.json`: valid unmapped rows remain published; rejected rows include source row and reason; conflicting duplicates fail rather than being selected.
6. Verify the manifest row equation, artifact hashes, deterministic rerun, and `pmtiles verify` before publication.
7. Save the receipt and manifest paths as evidence. Refuse publication if any provenance or quality gate fails; never waive a failure in prose.
