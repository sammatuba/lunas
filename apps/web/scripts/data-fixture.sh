#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
cd "$ROOT"

DF=(uv run --project packages/data-foundation data-foundation)

echo "== fixture lane 1/2: conflicting duplicate fixture must fail =="
set +e
CONFLICT_OUTPUT=$("${DF[@]}" build --config apps/web/data/fixture-build.yml 2>&1)
CONFLICT_EXIT=$?
set -e
printf '%s\n' "$CONFLICT_OUTPUT"
if [ "$CONFLICT_EXIT" -eq 0 ]; then
  echo "FAIL: conflicting duplicate fixture build exited 0" >&2
  exit 1
fi
for needle in "duplicate-conflict" "HFF-100" "row 1" "row 2"; do
  if ! printf '%s' "$CONFLICT_OUTPUT" | grep -q -- "$needle"; then
    echo "FAIL: conflict error output missing '$needle'" >&2
    exit 1
  fi
done
echo "ok: build refused conflicting duplicate, naming facilityId and both source rows"

echo "== fixture lane 2/2: good two-source fixture build =="
"${DF[@]}" build --config apps/web/data/fixture-good.yml

for artifact in facilities.parquet facilities.json facilities.geojson quality-report.json manifest.json; do
  if [ ! -f ".local/artifacts-hff-fixture-good/$artifact" ]; then
    echo "FAIL: expected artifact .local/artifacts-hff-fixture-good/$artifact is missing" >&2
    exit 1
  fi
done

"${DF[@]}" verify --config apps/web/data/fixture-good.yml

uv run --project packages/data-foundation python - <<'PY'
import json
from pathlib import Path

artifacts = Path(".local/artifacts-hff-fixture-good")
report = json.loads((artifacts / "quality-report.json").read_text(encoding="utf-8"))
print("rowCounts:", json.dumps(report["rowCounts"], sort_keys=True))
assert report["rowCounts"] == {
    "input": 6,
    "published": 5,
    "rejected": 1,
    "unmapped": 1,
    "equivalentDuplicates": 0,
}, report["rowCounts"]
rejections = report["rejections"]
assert any(
    entry["reason"] == "coordinates-out-of-range" and entry["row"] == 3
    for entry in rejections
), rejections
print("ok: quality report names coordinates-out-of-range with source row 3")

records = json.loads((artifacts / "facilities.json").read_text(encoding="utf-8"))
assert len(records) == 5, records
by_id = {record["facilityId"]: record for record in records}

unmapped = by_id["HFF-002"]
assert unmapped["latitude"] is None and unmapped["coordinatePrecision"] is None, unmapped

# Divergent-column extras staging: the hospital source maps serviceCapability
# from serv_cap while the abtc source maps it from Service_Ca; both must land.
hospital = by_id["HFF-001"]
assert hospital["serviceCapability"] == "Level 2", hospital
assert hospital["bedCapacity"] == 150, hospital
assert hospital["coordinatePrecision"] == "exact", hospital
assert hospital["ownership"] is None, hospital

abtc = by_id["HFF-101"]
assert abtc["ownership"] == "Government", abtc
assert abtc["bedCapacity"] == 0, abtc
assert abtc["email"] == "abtc@baguio.example", abtc
assert abtc["coordinatePrecision"] == "exact", abtc

abtc_private = by_id["HFF-102"]
assert abtc_private["serviceCapability"] == "N/A", abtc_private
assert abtc_private["coordinatePrecision"] == "approximate", abtc_private

partial = by_id["HFF-004"]
assert partial["serviceCapability"] is None, partial
assert partial["coordinatePrecision"] == "unknown", partial
print("ok: extras published per source columns; ownership and precision mapped")
PY

echo "fixture lane passed"
exit 0
