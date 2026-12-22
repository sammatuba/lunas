import json

import pytest
import yaml
from helpers import write_config, write_csv, write_receipt_for

from data_foundation import BuildError, ConfigError
from data_foundation.manifest import verify_manifest
from data_foundation.pipeline import build_config

ROWS = [
    "A-1,Alpha Center,Clinic,North,10.5,123.25\n",
    "A-2,Beta Center,Clinic,,11.5,124.25\n",
    "B-1,Alpha Center,Provider,Northern,,\n",
    "B-2,Beta Center,Provider,South,,\n",
    "B-3,Gamma Center,Provider,South,,\n",
]


def build(tmp_path, pairs, fill=("region",)):
    csv_path = write_csv(tmp_path, "source.csv", ROWS)
    receipt = write_receipt_for(tmp_path, "receipt.json", csv_path)
    output = tmp_path / "out"
    config_path = write_config(
        tmp_path, output_dir=output, csv_path=csv_path, receipt_path=receipt
    )
    (tmp_path / "pairs.csv").write_text(
        "primaryId,secondaryId,note\n" + "".join(f"{a},{b},x\n" for a, b in pairs),
        encoding="utf-8",
    )
    config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    config["crosswalk"] = {"path": "pairs.csv", "fill": list(fill)}
    config_path.write_text(yaml.safe_dump(config), encoding="utf-8")
    result = build_config(config_path)
    verify_manifest(output / "manifest.json")
    records = json.loads((output / "points.json").read_text(encoding="utf-8"))
    report = json.loads((output / "quality-report.json").read_text(encoding="utf-8"))
    return {r["facilityId"]: r for r in records}, result["rowCounts"], report


def test_primary_wins_blanks_fill_and_the_secondary_record_is_kept(tmp_path):
    records, counts, report = build(tmp_path, [("A-1", "B-1"), ("A-2", "B-2")])
    assert sorted(records) == ["A-1", "A-2", "B-3"]

    differing = records["A-1"]
    assert (differing["region"], differing["facilityType"]) == ("North", "Clinic")
    assert differing["latitude"] == 10.5
    assert differing["secondaryRecord"]["region"] == "Northern"
    assert differing["secondaryRecord"]["filledFields"] == []
    assert differing["secondaryRecord"]["sourceUrl"] == "fixture://source.csv"

    assert records["A-2"]["region"] == "South"
    assert records["A-2"]["secondaryRecord"]["filledFields"] == ["region"]
    assert records["B-3"]["secondaryRecord"] is None

    assert (counts["published"], counts["merged"], counts["unmapped"]) == (3, 2, 1)
    assert report["crosswalk"]["filled"] == {"region": 1}
    assert report["crosswalk"]["differing"] == {"region": 1}


@pytest.mark.parametrize(
    "pairs",
    [
        [("A-1", "B-9")],
        [("A-1", "B-1"), ("A-2", "B-1")],
        [("A-1", "B-1"), ("B-1", "B-2")],
    ],
)
def test_a_missing_or_reused_id_fails_the_build(tmp_path, pairs):
    with pytest.raises(BuildError, match="stale"):
        build(tmp_path, pairs)


def test_identity_and_unknown_fields_cannot_be_filled(tmp_path):
    with pytest.raises(ConfigError, match="cannot fill: facilityId, nope"):
        build(tmp_path, [("A-1", "B-1")], fill=("facilityId", "nope"))
