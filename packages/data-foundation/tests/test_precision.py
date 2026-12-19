"""Value-map support for the derived coordinatePrecision field."""

import json

import pytest
from test_extras import (
    mapping_yaml,
    read_records,
    source_block,
    write_config_for,
)

from data_foundation import MappingError
from data_foundation.pipeline import build_config, load_mapping, merge_extras

PRECISION_HEADER = "site_code,site_name,site_type,admin_region,lat,lon,prec\n"

PRECISION_ROWS = [
    # mapped status, High -> exact
    "S-1,Alpha Center,Clinic,North,10.5,123.25,High\n",
    # mapped status, Medium -> approximate
    "S-2,Beta Center,Clinic,North,11.0,122.0,Medium\n",
    # mapped status, unmatched raw value -> unknown fallback
    "S-3,Gamma Clinic,Clinic,South,9.0,123.0,surveyed\n",
    # unmapped status (no coordinates) -> null precision regardless of value
    "S-4,Delta Clinic,Clinic,South,,not-recorded,High\n",
]

PRECISION_EXTRAS = (
    "      prec:\n"
    "        target: coordinatePrecision\n"
    "        type: string\n"
    "        values:\n"
    "          High: exact\n"
    "          Medium: approximate\n"
    "          Low: approximate\n"
)

STAGED_PRECISION_ENTRY = {
    "column": "prec",
    "target": "coordinatePrecision",
    "type": "string",
    "values": {"High": "exact", "Medium": "approximate", "Low": "approximate"},
    "stagedAs": "__precision_raw",
}


def test_precision_value_map_publishes_canonical_enum(tmp_path, monkeypatch):
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "1700000000")
    config_path = write_config_for(
        tmp_path,
        mapping_yaml(source_block("test-src", extras=PRECISION_EXTRAS)),
        [("test-src", PRECISION_HEADER, PRECISION_ROWS)],
    )

    build_config(config_path)

    records = {
        record["facilityId"]: record for record in read_records(tmp_path / "out")
    }
    assert records["S-1"]["coordinatePrecision"] == "exact"
    assert records["S-2"]["coordinatePrecision"] == "approximate"
    assert records["S-3"]["coordinatePrecision"] == "unknown"
    assert records["S-4"]["latitude"] is None
    assert records["S-4"]["coordinatePrecision"] is None

    geojson = json.loads(
        (tmp_path / "out" / "points.geojson").read_text(encoding="utf-8")
    )
    properties = {
        feature["properties"]["facilityId"]: feature["properties"]
        for feature in geojson["features"]
    }
    assert properties["S-1"]["coordinatePrecision"] == "exact"


def test_precision_target_requires_values_map(tmp_path):
    (tmp_path / "mapping.yml").write_text(
        mapping_yaml(
            source_block("test-src", extras="      prec: coordinatePrecision\n")
        ),
        encoding="utf-8",
    )
    with pytest.raises(MappingError, match="values"):
        load_mapping(tmp_path / "mapping.yml")


def test_precision_conflicting_maps_across_sources_fail():
    clashing = dict(STAGED_PRECISION_ENTRY, values={"High": "approximate"})
    with pytest.raises(MappingError, match="values"):
        merge_extras(
            {"a": {"extras": [STAGED_PRECISION_ENTRY]}, "b": {"extras": [clashing]}}
        )


def test_precision_identical_maps_merge_once():
    merged = merge_extras(
        {
            "a": {"extras": [STAGED_PRECISION_ENTRY]},
            "b": {"extras": [dict(STAGED_PRECISION_ENTRY)]},
        }
    )
    assert merged == [STAGED_PRECISION_ENTRY]
