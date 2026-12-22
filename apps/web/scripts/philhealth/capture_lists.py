#!/usr/bin/env python3
"""Capture the PhilHealth accredited-facility lists into .local/raw.

Reads the index page, downloads every list the extractor knows, and records
each file's SHA-256 with the capture time in capture.json. PhilHealth replaces
these files in place, so back a capture up once it is made (data:archive).

Nothing is kept unless the page links exactly the expected lists: a new,
renamed or missing list needs a decision, not a guess.

Usage (mise run data:capture):
  python apps/web/scripts/philhealth/capture_lists.py           capture and extract
  python apps/web/scripts/philhealth/capture_lists.py --check   only report changes
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from extract_lists import INDEX_URL, LISTS, list_stem

ROOT = Path(__file__).resolve().parents[4]
RAW = ROOT / ".local" / "raw"
BUILD_CONFIG = ROOT / "apps" / "web" / "data" / "build.yml"


def linked_lists(html: str) -> list[str]:
    """The PDF names the index page links, once each."""
    return sorted(set(re.findall(r'href="([^"/]+\.pdf)"', html, flags=re.I)))


def unexpected(names: list[str]) -> list[str]:
    """What stops a capture: lists we do not know, miss, or see twice."""
    stems = [list_stem(name) for name in names]
    known = {stem for _, stem, _ in LISTS}
    return [
        *(f"new list: {n}" for n in names if list_stem(n) not in known),
        *(f"no longer linked: {stem}" for stem in sorted(known - set(stems))),
        *(f"linked twice: {s}" for s in sorted({s for s in stems if stems.count(s) > 1})),
    ]


def fetch(url: str) -> bytes:
    """The site stalls at random, so give up on a silent transfer and retry.

    curl restarts a file from the beginning on a retry; on a pipe it would
    append the second attempt to the first.
    """
    with tempfile.TemporaryDirectory() as folder:
        target = Path(folder) / "download"
        subprocess.run(
            [
                *("curl", "--fail", "--silent", "--location", "--output", str(target)),
                *("--user-agent", "Mozilla/5.0", "--connect-timeout", "15"),
                *("--speed-limit", "1", "--speed-time", "10"),
                *("--retry", "6", "--retry-all-errors", "--retry-delay", "2", url),
            ],
            check=True,
        )
        return target.read_bytes()


def fetch_pdf(name: str) -> bytes:
    data = fetch(INDEX_URL + name)
    if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
        raise SystemExit(f"{name} is not a complete PDF; nothing was kept")
    return data


def published_hashes() -> dict[str, str]:
    """SHA-256 by list in the capture build.yml publishes today."""
    receipt = re.search(r"receiptPath: \S*(\.local/raw/philhealth\S+)", BUILD_CONFIG.read_text())
    path = ROOT / receipt.group(1) if receipt else None
    if path is None or not path.is_file():
        return {}
    files = json.loads(path.read_text())["files"]
    return {list_stem(f["path"]): f["sha256"] for f in files if f["path"].endswith(".pdf")}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    names = linked_lists(fetch(INDEX_URL).decode("utf-8", "replace"))
    problems = unexpected(names)
    if problems:
        print("The index page changed; nothing was captured:", *problems, sep="\n  ")
        return 1
    retrieved_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with ThreadPoolExecutor(4) as pool:
        files = dict(zip(names, pool.map(fetch_pdf, names)))

    before = published_hashes()
    digests = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
    changed = [name for name in names if before.get(list_stem(name)) != digests[name]]
    print(f"{len(names)} lists, {len(changed)} changed since the published capture:")
    print(*(f"  {name}" for name in changed), sep="\n")
    if args.check or not changed:
        return 0

    capture = RAW / f"philhealth-accredited-{retrieved_at[:10]}"
    if capture.exists():
        print(f"{capture} already exists; nothing was written")
        return 1
    staged = capture.with_suffix(".partial")
    shutil.rmtree(staged, ignore_errors=True)
    (staged / "pdfs").mkdir(parents=True)
    for name, data in files.items():
        (staged / "pdfs" / name).write_bytes(data)
    (staged / "capture.json").write_text(
        json.dumps(
            {
                "sourceUrl": INDEX_URL,
                "retrievedAt": retrieved_at,
                "files": [
                    {"path": n, "sha256": digests[n], "bytes": len(files[n])} for n in names
                ],
            },
            indent=2,
        )
        + "\n"
    )
    staged.rename(capture)
    print(f"captured {capture}")
    return subprocess.call(
        [
            *(sys.executable, str(Path(__file__).with_name("extract_lists.py"))),
            *("--pdfs-dir", str(capture / "pdfs")),
            *("--out-dir", str(capture)),
            *("--prior-receipt", str(capture / "capture.json")),
        ]
    )


if __name__ == "__main__":
    sys.exit(main())
