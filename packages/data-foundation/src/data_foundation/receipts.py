import hashlib
import json
import shutil
from pathlib import Path

from data_foundation import CaptureError, ReceiptError
from data_foundation.manifest import sha256_file, utc_timestamp, write_json_canonical

RECEIPT_FIELDS = (
    "sourceId",
    "sourceUrl",
    "retrievedAt",
    "sha256",
    "files",
    "license",
    "notes",
)


def aggregate_sha256(digests) -> str:
    combined = hashlib.sha256()
    for digest in sorted(digests):
        combined.update(bytes.fromhex(digest))
    return combined.hexdigest()


def write_receipt(
    receipt_path,
    *,
    source_id,
    source_url,
    files,
    license="",
    notes="",
    retrieved_at=None,
):
    receipt_path = Path(receipt_path)
    entries = []
    for file_path in files:
        file_path = Path(file_path)
        if not file_path.is_file():
            raise CaptureError(f"receipt file does not exist: {file_path}")
        entries.append(
            {
                "path": file_path.name,
                "sha256": sha256_file(file_path),
                "bytes": file_path.stat().st_size,
            }
        )
    entries.sort(key=lambda entry: entry["path"])
    receipt = {
        "sourceId": source_id,
        "sourceUrl": source_url,
        "retrievedAt": retrieved_at or utc_timestamp(),
        "sha256": aggregate_sha256([entry["sha256"] for entry in entries]),
        "files": entries,
        "license": license,
        "notes": notes,
    }
    receipt_path.parent.mkdir(parents=True, exist_ok=True)
    write_json_canonical(receipt_path, receipt)
    return receipt


def capture(
    *, source_id, source_url, files, license="", notes="", raw_dir=".local/raw"
):
    if not files:
        raise CaptureError("capture requires at least one file")
    destination_dir = Path(raw_dir) / source_id
    destination_dir.mkdir(parents=True, exist_ok=True)
    copied = []
    for file_path in files:
        file_path = Path(file_path)
        if not file_path.is_file():
            raise CaptureError(f"cannot capture missing file: {file_path}")
        target = destination_dir / file_path.name
        shutil.copyfile(file_path, target)
        copied.append(target)
    receipt_path = destination_dir / "receipt.json"
    write_receipt(
        receipt_path,
        source_id=source_id,
        source_url=source_url,
        files=copied,
        license=license,
        notes=notes,
    )
    return receipt_path


def load_receipt(receipt_path) -> dict:
    path = Path(receipt_path)
    try:
        receipt = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ReceiptError(f"receipt not found: {path}") from None
    except json.JSONDecodeError as exc:
        raise ReceiptError(f"receipt is not valid JSON: {path}: {exc}") from exc
    missing = [field for field in RECEIPT_FIELDS if field not in receipt]
    if missing:
        raise ReceiptError(f"receipt {path} missing fields: {', '.join(missing)}")
    files = receipt["files"]
    if not isinstance(files, list) or not files:
        raise ReceiptError(f"receipt {path} lists no captured files")
    for entry in files:
        if not isinstance(entry, dict) or "path" not in entry or "sha256" not in entry:
            raise ReceiptError(f"receipt {path} has a file entry without path/sha256")
    return receipt


def resolve_source_csv(receipt_path, csv_override=None):
    receipt = load_receipt(receipt_path)
    base_dir = Path(receipt_path).parent
    matched_entry = None
    if csv_override is not None:
        override = Path(csv_override)
        csv_path = override if override.is_absolute() else base_dir / override
        name = csv_path.name
        matched_entry = next(
            (entry for entry in receipt["files"] if Path(entry["path"]).name == name),
            None,
        )
    else:
        matches = [
            entry
            for entry in receipt["files"]
            if entry["path"].lower().endswith(".csv")
        ]
        if len(matches) != 1:
            raise ReceiptError(
                f"receipt {receipt_path} must list exactly one .csv file, "
                f"found {len(matches)}; pass an explicit csvPath to disambiguate"
            )
        matched_entry = matches[0]
        csv_path = base_dir / matched_entry["path"]
    if not csv_path.is_file():
        raise ReceiptError(f"captured csv not found: {csv_path}")
    if matched_entry is not None:
        actual = sha256_file(csv_path)
        if actual != matched_entry["sha256"]:
            raise ReceiptError(
                f"captured file {csv_path} fails receipt sha256 check: "
                f"receipt says {matched_entry['sha256']}, file hashes to {actual}"
            )
    return receipt, csv_path
