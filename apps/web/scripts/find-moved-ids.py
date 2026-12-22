#!/usr/bin/env python3
"""Redirect facility ids that changed although the facility did not.

PhilHealth publishes no ids, so ours derive from name and place, plus the street
address once a second branch appears. A new capture can therefore move an
unchanged facility to a new id. This compares the committed registry of a git
ref (what the live site was built from) with the current one and records, in
data/moved-facilities.csv, each vanished id whose name, place and address match
exactly one current record. Everything else that vanished stays a 404.

Usage: find-moved-ids.py <git ref>
"""

from __future__ import annotations

import csv
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "philhealth"))

from extract_lists import norm_text  # noqa: E402

APP = Path(__file__).resolve().parent.parent
REGISTRY = "deployed-artifacts/facilities.json"
IDENTITY = ("name", "region", "province", "cityMunicipality", "address")


def identity(record: dict) -> tuple[str, ...]:
    return tuple(
        norm_text(record[field] or "").replace(" ", "") for field in IDENTITY
    )


def moved_ids(
    before: list[dict], now: list[dict], merged: dict[str, str], known: dict[str, str]
) -> dict[str, str]:
    """Old id -> current id. `known` holds the moves recorded so far."""
    current = {record["facilityId"] for record in now}
    places = defaultdict(list)
    for record in now:
        places[identity(record)].append(record["facilityId"])
    moves = {}
    for record in before:
        old = record["facilityId"]
        if old not in current and old not in merged:
            matches = places[identity(record)]
            if len(matches) == 1 and all(identity(record)):
                moves[old] = matches[0]
    for old, target in known.items():
        target = moves.get(target) or merged.get(target) or target
        if old not in current and old not in merged and target in current:
            moves.setdefault(old, target)
    return moves


def main() -> int:
    shown = subprocess.run(
        ["git", "show", f"{sys.argv[1]}:./{REGISTRY}"],
        cwd=APP,
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    before = json.loads(shown)
    now = json.loads((APP / REGISTRY).read_text(encoding="utf-8"))
    with (APP / "data/doh-philhealth-crosswalk.csv").open(encoding="utf-8") as handle:
        merged = {r["secondaryId"]: r["primaryId"] for r in csv.DictReader(handle)}
    path = APP / "data/moved-facilities.csv"
    known = {}
    if path.exists():
        with path.open(encoding="utf-8") as handle:
            known = {r["secondaryId"]: r["primaryId"] for r in csv.DictReader(handle)}
    moves = moved_ids(before, now, merged, known)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["primaryId", "secondaryId", "name"])
        names = {record["facilityId"]: record["name"] for record in now}
        writer.writerows([new, old, names[new]] for old, new in sorted(moves.items()))
    old_ids = {record["facilityId"] for record in before}
    new_ids = {record["facilityId"] for record in now}
    gone = old_ids - new_ids
    redirected = len(gone & (merged.keys() | moves.keys()))
    print(
        f"{len(old_ids)} -> {len(new_ids)} facilities: "
        f"{len(new_ids - old_ids)} new pages, {redirected} redirect, "
        f"{len(gone) - redirected} become 404"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
