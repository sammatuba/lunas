import json

import duckdb
import pytest
import yaml

from data_foundation import DuplicateConflictError, MappingError
from data_foundation.manifest import sha256_file, verify_manifest
from data_foundation.pipeline import build_config, load_mapping, merge_extras

BASE_ROWS = [
    "S-1,Alpha Center,Clinic,North,10.5,123.25\n",
    "S-2,Beta Center,Clinic,North,,not-recorded\n",
    "S-3,Gamma Clinic,Clinic,South,9.0,-50.0\n",
]
BASE_HEADER = "site_code,site_name,site_type,admin_region,lat,lon\n"

# Golden sha256s produced by the pre-extension pipeline for the fixture above;
# the zero-config build must keep reproducing them byte for byte.
ZERO_CONFIG_GOLDEN = {
    "points.json": "572da69012a19205fb6a7700f0bbbe4db479be8efcaa57c7e73be4f45e171e0f",
    "points.geojson": (
        "c98656cebba5e89f8e18923462811a8a8256d7cd10af246870c7edb126811b6e"
    ),
    "rejected-rows.csv": (
        "0aebcaf6f3826f196bdb059ba00e0831ca8b5d6007df2f36c191e2f1ffbc4067"
    ),
}

BASE_QUALITY_REPORT_KEYS = {
    "schemaVersion",
    "generatedAt",
    "rowCounts",
    "sources",
    "diagnostics",
    "rejections",
    "unmappedRows",
}

ARTIFACT_NAMES = {
    "parquet": "points.parquet",
    "json": "points.json",
    "geojson": "points.geojson",
    "qualityReport": "quality-report.json",
    "manifest": "manifest.json",
    "rejectedRows": "rejected-rows.csv",
}


def write_source_csv(directory, name, header, rows):
    path = directory / name
    path.write_text(header + "".join(rows), encoding="utf-8")
    return path


def mapping_yaml(*source_blocks):
    body = "".join(source_blocks)
    return f"schemaVersion: 1\nsources:\n{body}"


def source_block(
    source_id,
    columns=(
        "      site_code: facilityId\n"
        "      site_name: name\n"
        "      site_type: facilityType\n"
        "      admin_region: region\n"
        "      lat: latitude\n"
        "      lon: longitude\n"
    ),
    extras=None,
):
    text = f"  {source_id}:\n    columns:\n{columns}"
    if extras is not None:
        text += f"    extras:\n{extras}"
    return text


def write_config_for(tmp_path, mapping_text, sources):
    """sources: list of (source_id, header, rows) tuples."""
    (tmp_path / "mapping.yml").write_text(mapping_text, encoding="utf-8")
    entries = []
    single = len(sources) == 1
    seen_names = set()
    for source_id, header, rows in sources:
        name = "source.csv" if single else f"{source_id}.csv"
        assert name not in seen_names
        seen_names.add(name)
        csv_path = write_source_csv(tmp_path, name, header, rows)
        from helpers import write_receipt_for

        receipt_path = write_receipt_for(
            tmp_path, f"{source_id}.receipt.json", csv_path, source_id=source_id
        )
        entries.append({"sourceId": source_id, "receiptPath": str(receipt_path)})
    config = {
        "schemaVersion": 1,
        "mapping": "mapping.yml",
        "outputDir": str(tmp_path / "out"),
        "artifacts": ARTIFACT_NAMES,
        "sources": entries,
    }
    config_path = tmp_path / "build.yml"
    config_path.write_text(yaml.safe_dump(config, sort_keys=False), encoding="utf-8")
    return config_path


def read_records(output_dir):
    return json.loads((output_dir / "points.json").read_text(encoding="utf-8"))


def read_report(output_dir):
    return json.loads((output_dir / "quality-report.json").read_text(encoding="utf-8"))


def test_zero_config_build_is_byte_stable(tmp_path, monkeypatch):
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "1700000000")
    config_path = write_config_for(
        tmp_path,
        mapping_yaml(source_block("test-src")),
        [("test-src", BASE_HEADER, BASE_ROWS)],
    )
    output_dir = tmp_path / "out"

    build_config(config_path)
    for name, expected in ZERO_CONFIG_GOLDEN.items():
        assert sha256_file(output_dir / name) == expected, f"{name} drifted"

    report = read_report(output_dir)
    assert set(report) == BASE_QUALITY_REPORT_KEYS

    rerun_root = tmp_path / "rerun-lane"
    rerun_root.mkdir()
    rerun_config = write_config_for(
        rerun_root,
        mapping_yaml(source_block("test-src")),
        [("test-src", BASE_HEADER, BASE_ROWS)],
    )
    build_config(rerun_config)
    for name in (
        "points.parquet",
        *ZERO_CONFIG_GOLDEN,
        "manifest.json",
        "quality-report.json",
    ):
        first = sha256_file(output_dir / name)
        second = sha256_file(rerun_root / "out" / name)
        assert first == second, f"{name} is not deterministic"
    verify_manifest(output_dir / "manifest.json")


def test_extra_columns_round_trip(tmp_path, monkeypatch):
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "1700000000")
    header = "site_code,site_name,site_type,admin_region,lat,lon,note,score,level\n"
    rows = [
        "S-1,Alpha Center,Clinic,North,10.5,123.25,alpha note,42,3\n",
        "S-2,Beta Center,Clinic,North,,,beta note,seven,5\n",
        "S-3,Gamma Clinic,Clinic,South,9.0,-50.0,skipped row,12,2\n",
        "S-4,Delta Center,Clinic,East,11.0,122.0,,,\n",
    ]
    extras = (
        "      note: note\n"
        "      score:\n"
        "        target: score\n"
        "        type: integer\n"
        "      level:\n"
        "        target: level\n"
        "        type: integer\n"
    )
    config_path = write_config_for(
        tmp_path,
        mapping_yaml(source_block("test-src", extras=extras)),
        [("test-src", header, rows)],
    )
    output_dir = tmp_path / "out"

    result = build_config(config_path)
    assert result["rowCounts"]["published"] == 3
    assert result["rowCounts"]["rejected"] == 1

    records = read_records(output_dir)
    by_id = {record["facilityId"]: record for record in records}
    assert by_id["S-1"]["note"] == "alpha note"
    assert by_id["S-1"]["score"] == 42
    assert by_id["S-1"]["level"] == 3
    assert by_id["S-2"]["score"] is None
    assert by_id["S-2"]["level"] == 5
    assert by_id["S-4"]["note"] is None
    assert by_id["S-4"]["score"] is None
    assert by_id["S-4"]["level"] is None
    # unmapped row keeps its extras with null coordinates
    assert by_id["S-2"]["latitude"] is None

    geojson = json.loads((output_dir / "points.geojson").read_text(encoding="utf-8"))
    properties = {
        feature["properties"]["facilityId"]: feature["properties"]
        for feature in geojson["features"]
    }
    assert set(properties) == {"S-1", "S-4"}
    assert properties["S-1"]["note"] == "alpha note"
    assert properties["S-1"]["score"] == 42
    assert properties["S-4"]["note"] is None
    assert properties["S-4"]["score"] is None

    con = duckdb.connect()
    try:
        schema = con.execute(
            "SELECT column_name, column_type FROM "
            "(DESCRIBE SELECT * FROM read_parquet(?))",
            [str(output_dir / "points.parquet")],
        ).fetchall()
        values = con.execute(
            'SELECT "facilityId", "note", "score", "level" FROM read_parquet(?) '
            'ORDER BY "facilityId"',
            [str(output_dir / "points.parquet")],
        ).fetchall()
    finally:
        con.close()
    names = [name for name, _ in schema]
    assert names[names.index("sourceId") + 1 :] == ["note", "score", "level"]
    assert schema[-3:] == [
        ("note", "VARCHAR"),
        ("score", "BIGINT"),
        ("level", "BIGINT"),
    ]
    assert values == [
        ("S-1", "alpha note", 42, 3),
        ("S-2", "beta note", None, 5),
        ("S-4", None, None, None),
    ]

    report = read_report(output_dir)
    assert set(report) - BASE_QUALITY_REPORT_KEYS == {"coercedIntegerFailures"}
    assert report["coercedIntegerFailures"] == {"score": 2, "level": 1}

    manifest = json.loads((output_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["rowCounts"] == result["rowCounts"]
    verify_manifest(output_dir / "manifest.json")


def test_conflicting_duplicates_still_fail_with_extras(tmp_path):
    header = "site_code,site_name,site_type,admin_region,lat,lon,note,score\n"
    rows = [
        "D-1,Duplicate One,Clinic,East,11.0,122.0,note-a,1\n",
        "D-1,Duplicate Two,Clinic,East,11.0,122.5,note-b,2\n",
    ]
    extras = (
        "      note: note\n      score:\n        target: score\n        type: integer\n"
    )
    config_path = write_config_for(
        tmp_path,
        mapping_yaml(source_block("test-src", extras=extras)),
        [("test-src", header, rows)],
    )
    with pytest.raises(DuplicateConflictError) as excinfo:
        build_config(config_path)
    message = str(excinfo.value)
    assert "duplicate-conflict" in message
    assert "test-src row 1" in message
    assert "test-src row 2" in message


def test_equivalent_duplicates_differing_only_in_extras_dedupe(tmp_path):
    header = "site_code,site_name,site_type,admin_region,lat,lon,note,score\n"
    rows = [
        "D-1,Duplicate One,Clinic,East,11.0,122.0,first note,1\n",
        "D-1,Duplicate One,Clinic,East,11.0,122.0,second note,2\n",
        "U-1,Lone Center,Clinic,West,,,,\n",
    ]
    extras = (
        "      note: note\n      score:\n        target: score\n        type: integer\n"
    )
    config_path = write_config_for(
        tmp_path,
        mapping_yaml(source_block("test-src", extras=extras)),
        [("test-src", header, rows)],
    )
    result = build_config(config_path)
    assert result["rowCounts"]["equivalentDuplicates"] == 1
    assert result["rowCounts"]["published"] == 2

    records = read_records(tmp_path / "out")
    duplicate = next(r for r in records if r["facilityId"] == "D-1")
    assert duplicate["note"] == "first note"


def test_sources_without_extras_publish_null_columns_and_no_false_counts(tmp_path):
    shared = (
        "      site_code: facilityId\n"
        "      site_name: name\n"
        "      site_type: facilityType\n"
        "      lat: latitude\n"
        "      lon: longitude\n"
    )
    extras = "      score:\n        target: score\n        type: integer\n"
    mapping_text = mapping_yaml(
        source_block("src-a", columns=shared, extras=extras),
        source_block("src-b", columns=shared),
    )
    config_path = write_config_for(
        tmp_path,
        mapping_text,
        [
            (
                "src-a",
                "site_code,site_name,site_type,lat,lon,score\n",
                ["A-1,Alpha One,Clinic,10.5,123.25,7\n"],
            ),
            (
                "src-b",
                "site_code,site_name,site_type,lat,lon\n",
                ["B-1,Beta One,Clinic,12.0,121.0\n"],
            ),
        ],
    )

    build_config(config_path)
    records = read_records(tmp_path / "out")
    by_id = {record["facilityId"]: record for record in records}
    assert by_id["A-1"]["score"] == 7
    assert by_id["B-1"]["score"] is None

    report = read_report(tmp_path / "out")
    assert report["coercedIntegerFailures"] == {"score": 0}


def test_mapping_rejects_invalid_extras(tmp_path):
    def resolve(extras):
        text = mapping_yaml(source_block("test-src", extras=extras))
        path = tmp_path / "mapping.yml"
        path.write_text(text, encoding="utf-8")
        return load_mapping(path)

    with pytest.raises(MappingError, match="reserved output field"):
        resolve("      lat: latitude\n")
    with pytest.raises(MappingError, match="unsupported type"):
        resolve("      x:\n        target: x\n        type: float\n")
    with pytest.raises(MappingError, match="needs"):
        resolve("      x:\n        type: integer\n")
    with pytest.raises(MappingError, match="unknown keys"):
        resolve("      x:\n        target: x\n        widget: yes\n")
    with pytest.raises(MappingError, match="more than once"):
        resolve("      a: dup\n      b: dup\n")
    with pytest.raises(MappingError, match="invalid 'extras' map"):
        resolve("      - not-a-mapping\n")

    resolved = resolve(
        "      a: plain\n      b:\n        target: num\n        type: integer\n"
    )
    entry = resolved["test-src"]
    assert entry["columns"]["facilityId"] == "site_code"
    assert entry["columns"]["latitude"] == "lat"
    assert entry["extras"] == [
        {"column": "a", "target": "plain", "type": "string"},
        {"column": "b", "target": "num", "type": "integer"},
    ]


def test_conflicting_extra_types_across_sources_fail(tmp_path):
    shared = (
        "      site_code: facilityId\n"
        "      site_name: name\n"
        "      site_type: facilityType\n"
    )
    mapping_text = mapping_yaml(
        source_block("src-a", columns=shared, extras="      score: score\n"),
        source_block(
            "src-b",
            columns=shared,
            extras="      score:\n        target: score\n        type: integer\n",
        ),
    )
    path = tmp_path / "mapping.yml"
    path.write_text(mapping_text, encoding="utf-8")
    with pytest.raises(MappingError, match="conflicting types"):
        merge_extras(load_mapping(path))


def test_divergent_column_names_for_shared_targets_stage_per_source(tmp_path):
    """Sources may map the same extra target from differently named columns.

    The merged extra list fixes output order; each source's view must stage
    from its own columns — this exact shape crashed with a DuckDB binder error
    before per-source resolution existed.
    """
    monkey_columns = (
        "      site_code: facilityId\n"
        "      site_name: name\n"
        "      site_type: facilityType\n"
        "      lat: latitude\n"
        "      lon: longitude\n"
    )
    extras_a = (
        "      cap_a: capability\n"
        "      num_a:\n"
        "        target: total\n"
        "        type: integer\n"
    )
    extras_b = (
        "      cap_b: capability\n"
        "      num_b:\n"
        "        target: total\n"
        "        type: integer\n"
    )
    mapping_text = mapping_yaml(
        source_block("src-a", columns=monkey_columns, extras=extras_a),
        source_block("src-b", columns=monkey_columns, extras=extras_b),
    )
    config_path = write_config_for(
        tmp_path,
        mapping_text,
        [
            (
                "src-a",
                "site_code,site_name,site_type,lat,lon,cap_a,num_a\n",
                ["A-1,Alpha One,Clinic,10.5,123.25,alpha cap,7\n"],
            ),
            (
                "src-b",
                "site_code,site_name,site_type,lat,lon,cap_b,num_b\n",
                ["B-1,Beta One,Clinic,12.0,121.0,beta cap,9\n"],
            ),
        ],
    )

    build_config(config_path)
    records = read_records(tmp_path / "out")
    by_id = {record["facilityId"]: record for record in records}
    assert by_id["A-1"]["capability"] == "alpha cap"
    assert by_id["A-1"]["total"] == 7
    assert by_id["B-1"]["capability"] == "beta cap"
    assert by_id["B-1"]["total"] == 9

    report = read_report(tmp_path / "out")
    assert report["coercedIntegerFailures"] == {"total": 0}
