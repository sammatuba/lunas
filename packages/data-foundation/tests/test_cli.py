import json

import pytest
from helpers import write_config, write_csv, write_receipt_for

from data_foundation.cli import main


@pytest.fixture(autouse=True)
def isolate_epoch(monkeypatch):
    monkeypatch.delenv("SOURCE_DATE_EPOCH", raising=False)


ROWS = [
    "S-1,Alpha Center,Clinic,North,10.5,123.25\n",
    "S-2,Beta Center,Clinic,North,,not-recorded\n",
]

CONFLICT_ROWS = [
    "S-1,Alpha Center,Clinic,North,10.5,123.25\n",
    "S-1,Alpha Center Renamed,Clinic,North,10.5,123.25\n",
]


def _fixture(tmp_path, rows):
    csv_path = write_csv(tmp_path, "source.csv", rows)
    receipt_path = write_receipt_for(tmp_path, "source.receipt.json", csv_path)
    return write_config(
        tmp_path,
        output_dir=tmp_path / "out",
        csv_path=csv_path,
        receipt_path=receipt_path,
    )


def test_capture_writes_receipt_and_copies_files(tmp_path):
    source = tmp_path / "incoming.csv"
    source.write_text("a,b\n1,2\n", encoding="utf-8")
    raw_dir = tmp_path / "raw"
    exit_code = main(
        [
            "capture",
            "--source-id",
            "cap-src",
            "--source-url",
            "https://example.test/cap-src.csv",
            "--license",
            "CC-BY-4.0",
            "--notes",
            "test capture",
            "--raw-dir",
            str(raw_dir),
            str(source),
        ]
    )
    assert exit_code == 0
    receipt_path = raw_dir / "cap-src" / "receipt.json"
    assert receipt_path.is_file()
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    assert receipt["sourceId"] == "cap-src"
    assert receipt["sourceUrl"] == "https://example.test/cap-src.csv"
    assert receipt["license"] == "CC-BY-4.0"
    assert receipt["retrievedAt"].endswith("Z")
    assert len(receipt["files"]) == 1
    captured = raw_dir / "cap-src" / "incoming.csv"
    assert captured.read_bytes() == source.read_bytes()


def test_build_and_verify_via_cli(tmp_path, capsys):
    config_path = _fixture(tmp_path, ROWS)
    assert main(["build", "--config", str(config_path)]) == 0
    manifest = tmp_path / "out" / "manifest.json"
    assert manifest.is_file()
    out = capsys.readouterr()
    assert "rowCounts" in out.out
    assert main(["verify", str(manifest)]) == 0


def test_verify_allow_missing_artifacts(tmp_path):
    missing_manifest = tmp_path / "absent" / "manifest.json"
    assert main(["verify", str(missing_manifest), "--allow-missing-artifacts"]) == 0
    assert main(["verify", str(missing_manifest)]) == 1


def test_conflict_build_reports_named_error(tmp_path, capsys):
    config_path = _fixture(tmp_path, CONFLICT_ROWS)
    assert main(["build", "--config", str(config_path)]) == 1
    err = capsys.readouterr().err
    assert "duplicate-conflict" in err
    assert "S-1" in err
    assert "row 1" in err and "row 2" in err
