import hashlib
import json
import os
from datetime import UTC, datetime
from pathlib import Path

from data_foundation import ManifestError, VerificationError

SCHEMA_VERSION = 1


def utc_timestamp() -> str:
    raw = os.environ.get("SOURCE_DATE_EPOCH")
    if raw:
        try:
            moment = datetime.fromtimestamp(int(raw), tz=UTC)
        except ValueError as exc:
            raise ManifestError(f"invalid SOURCE_DATE_EPOCH {raw!r}: {exc}") from exc
    else:
        moment = datetime.now(UTC)
    return moment.isoformat(timespec="seconds").replace("+00:00", "Z")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json_canonical(path: Path, payload) -> None:
    text = json.dumps(payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def build_manifest(
    *,
    built_at: str,
    duckdb_version: str,
    source_receipts: dict,
    row_counts: dict,
    artifacts: list,
) -> dict:
    return {
        "schemaVersion": SCHEMA_VERSION,
        "builtAt": built_at,
        "duckdbVersion": duckdb_version,
        "sourceReceipt": source_receipts,
        "rowCounts": row_counts,
        "artifacts": artifacts,
    }


def load_manifest(manifest_path: Path) -> dict:
    try:
        manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ManifestError(f"manifest not found: {manifest_path}") from None
    except json.JSONDecodeError as exc:
        raise ManifestError(f"manifest is not valid JSON: {exc}") from exc
    if (
        not isinstance(manifest, dict)
        or manifest.get("schemaVersion") != SCHEMA_VERSION
    ):
        raise ManifestError(f"unsupported manifest schemaVersion at {manifest_path}")
    return manifest


def verify_manifest(manifest_path: Path, allow_missing_artifacts: bool = False) -> dict:
    manifest_path = Path(manifest_path)
    if allow_missing_artifacts and not manifest_path.exists():
        return {"skipped": True, "manifest": str(manifest_path)}
    manifest = load_manifest(manifest_path)
    base_dir = manifest_path.parent
    artifacts = manifest.get("artifacts", [])
    for artifact in artifacts:
        relative = artifact["path"]
        target = base_dir / relative
        if not target.is_file():
            raise VerificationError(f"missing artifact: {relative}")
        size = target.stat().st_size
        if size != artifact["bytes"]:
            raise VerificationError(
                f"artifact bytes mismatch for {relative}: "
                f"expected {artifact['bytes']}, found {size}"
            )
        digest = sha256_file(target)
        if digest != artifact["sha256"]:
            raise VerificationError(
                f"artifact hash mismatch for {relative}: "
                f"expected {artifact['sha256']}, found {digest}"
            )
    counts = manifest.get("rowCounts", {})
    input_rows = int(counts.get("input", 0))
    duplicates = int(counts.get("equivalentDuplicates", 0))
    merged = int(counts.get("merged", 0))
    published = int(counts.get("published", 0))
    rejected = int(counts.get("rejected", 0))
    if input_rows - duplicates - merged != published + rejected:
        raise VerificationError(
            "rowCounts equation failed: "
            f"input({input_rows}) - equivalentDuplicates({duplicates}) "
            f"- merged({merged}) != "
            f"published({published}) + rejected({rejected})"
        )
    return {
        "skipped": False,
        "manifest": str(manifest_path),
        "artifacts": len(artifacts),
        "rowCounts": counts,
    }
