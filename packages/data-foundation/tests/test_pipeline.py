import json

import duckdb
import pytest
from helpers import write_config, write_csv, write_receipt_for

from data_foundation import DuplicateConflictError
from data_foundation.manifest import sha256_file, verify_manifest
from data_foundation.pipeline import build_config

ROWS_A = [
    "S-1,Alpha Center,Clinic,North,10.5,123.25\n",
    "S-2,Beta Center,Clinic,North,,not-recorded\n",
    "S-3,Gamma Clinic,Clinic,South,9.0,-50.0\n",
    "D-1,Duplicate One,Clinic,East,11.0,122.0\n",
    "D-1,Duplicate Two,Clinic,East,11.0,122.5\n",
]

ROWS_B = ROWS_A[:3]

PUBLISHED_ARTIFACTS = (
    "points.parquet",
    "points.json",
    "points.geojson",
    "quality-report.json",
)


@pytest.fixture
def fixture_set(tmp_path):
    def make(rows):
        csv_path = write_csv(tmp_path, "source.csv", rows)
        receipt_path = write_receipt_for(tmp_path, "source.receipt.json", csv_path)
        return write_config(
            tmp_path,
            output_dir=tmp_path / "out",
            csv_path=csv_path,
            receipt_path=receipt_path,
        )

    return make


def test_conflicting_duplicate_fails_naming_both_rows(fixture_set):
    config_path = fixture_set(ROWS_A)
    with pytest.raises(DuplicateConflictError) as excinfo:
        build_config(config_path)
    message = str(excinfo.value)
    assert "duplicate-conflict" in message
    assert "D-1" in message
    assert "test-src row 4" in message
    assert "test-src row 5" in message


def test_build_emits_deterministic_artifacts(fixture_set, tmp_path, monkeypatch):
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "1700000000")
    config_path = fixture_set(ROWS_B)
    result = build_config(config_path)

    counts = result["rowCounts"]
    assert counts == {
        "input": 3,
        "published": 2,
        "unmapped": 1,
        "rejected": 1,
        "equivalentDuplicates": 0,
    }

    output_dir = tmp_path / "out"
    records = json.loads((output_dir / "points.json").read_text(encoding="utf-8"))
    assert [record["facilityId"] for record in records] == ["S-1", "S-2"]
    mapped = records[0]
    assert mapped["latitude"] == pytest.approx(10.5)
    assert mapped["longitude"] == pytest.approx(123.25)
    assert mapped["coordinatePrecision"] == "exact"
    assert mapped["sourceUrl"] == "fixture://source.csv"
    unmapped = records[1]
    assert unmapped["latitude"] is None and unmapped["longitude"] is None
    assert unmapped["coordinatePrecision"] is None

    con = duckdb.connect()
    try:
        parquet_rows, null_coords = con.execute(
            'SELECT count(*), count(*) FILTER (WHERE "latitude" IS NULL) '
            "FROM read_parquet(?)",
            [str(output_dir / "points.parquet")],
        ).fetchone()
    finally:
        con.close()
    assert parquet_rows == 2
    assert null_coords == 1

    geojson = json.loads((output_dir / "points.geojson").read_text(encoding="utf-8"))
    assert geojson["type"] == "FeatureCollection"
    assert len(geojson["features"]) == 1
    feature = geojson["features"][0]
    assert feature["geometry"]["coordinates"] == [123.25, 10.5]
    assert feature["properties"]["facilityId"] == "S-1"

    report = json.loads(
        (output_dir / "quality-report.json").read_text(encoding="utf-8")
    )
    rejection = next(
        entry
        for entry in report["rejections"]
        if entry["reason"] == "coordinates-out-of-range"
    )
    assert rejection["row"] == 3
    assert rejection["facilityId"] == "S-3"

    manifest = json.loads((output_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["schemaVersion"] == 1
    assert manifest["builtAt"] == "2023-11-14T22:13:20Z"
    assert manifest["duckdbVersion"] == duckdb.__version__
    assert manifest["rowCounts"] == counts
    artifact_paths = {artifact["path"] for artifact in manifest["artifacts"]}
    assert artifact_paths == set(PUBLISHED_ARTIFACTS)
    assert "rejected-rows.csv" not in artifact_paths

    verify_manifest(output_dir / "manifest.json")

    rerun_dir = tmp_path / "rerun"
    rerun_config = write_config(
        tmp_path,
        output_dir=rerun_dir,
        csv_path=tmp_path / "source.csv",
        receipt_path=tmp_path / "source.receipt.json",
    )
    build_config(rerun_config)
    for name in PUBLISHED_ARTIFACTS:
        first = sha256_file(output_dir / name)
        second = sha256_file(rerun_dir / name)
        assert first == second, f"{name} is not deterministic"


def test_verify_detects_tampered_artifact(fixture_set, tmp_path):
    config_path = fixture_set(ROWS_B)
    build_config(config_path)
    manifest_path = tmp_path / "out" / "manifest.json"
    verify_manifest(manifest_path)

    target = tmp_path / "out" / "points.json"
    original = bytes(bytearray(target.read_bytes()))
    tampered = bytearray(original)
    tampered[len(tampered) // 2] ^= 0xFF
    target.write_bytes(bytes(tampered))
    with pytest.raises(Exception, match="hash mismatch"):
        verify_manifest(manifest_path)
    target.write_bytes(original)


def test_verify_detects_rowcount_equation_break(tmp_path):
    from data_foundation.manifest import write_json_canonical

    manifest_path = tmp_path / "manifest.json"
    write_json_canonical(
        manifest_path,
        {
            "schemaVersion": 1,
            "builtAt": "2026-01-01T00:00:00Z",
            "duckdbVersion": "test",
            "sourceReceipt": {},
            "rowCounts": {"input": 5, "published": 2, "rejected": 1},
            "artifacts": [],
        },
    )
    from data_foundation import VerificationError

    with pytest.raises(VerificationError, match="equation"):
        verify_manifest(manifest_path)
