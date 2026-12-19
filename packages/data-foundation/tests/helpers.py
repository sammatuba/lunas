import yaml

HEADER = "site_code,site_name,site_type,admin_region,lat,lon\n"

MAPPING_YAML = """\
schemaVersion: 1
sources:
  test-src:
    columns:
      site_code: facilityId
      site_name: name
      site_type: facilityType
      admin_region: region
      lat: latitude
      lon: longitude
"""

ARTIFACT_NAMES = {
    "parquet": "points.parquet",
    "json": "points.json",
    "geojson": "points.geojson",
    "qualityReport": "quality-report.json",
    "manifest": "manifest.json",
    "rejectedRows": "rejected-rows.csv",
}


def write_csv(directory, name, rows):
    path = directory / name
    path.write_text(HEADER + "".join(rows), encoding="utf-8")
    return path


def write_receipt_for(directory, receipt_name, csv_path, source_id="test-src"):
    from data_foundation.receipts import write_receipt

    receipt_path = directory / receipt_name
    write_receipt(
        receipt_path,
        source_id=source_id,
        source_url=f"fixture://{csv_path.name}",
        files=[csv_path],
        license="testing",
        notes="synthetic pytest fixture",
    )
    return receipt_path


def write_config(root, *, output_dir, csv_path, receipt_path, mapping_text=None):
    (root / "mapping.yml").write_text(mapping_text or MAPPING_YAML, encoding="utf-8")
    config = {
        "schemaVersion": 1,
        "mapping": "mapping.yml",
        "outputDir": str(output_dir),
        "artifacts": ARTIFACT_NAMES,
        "sources": [{"sourceId": "test-src", "receiptPath": str(receipt_path)}],
    }
    config_path = root / "build.yml"
    config_path.write_text(yaml.safe_dump(config, sort_keys=False), encoding="utf-8")
    return config_path
