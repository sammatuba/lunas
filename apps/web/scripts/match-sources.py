#!/usr/bin/env python3
"""Match DOH NHFR records to PhilHealth records of the same facility.

The two sources share no identifier, so data/doh-philhealth-crosswalk.csv is
derived here and committed for review; the data lane (data/build.yml,
`crosswalk`) then merges exactly those pairs. Nothing is merged on a guess:

  1. same normalized name and same region;
  2. the DOH city's words all appear in the PhilHealth city ("CITY OF MANILA"
     and "ERMITA, MANILA"), reading "STA." as "SANTA" and the like;
  3. PhilHealth lists it under the matching category (hospital, animal bite);
  4. one record on each side satisfies 1-3, never several; if several do, the
     one in the same province;
  5. at least one independent field agrees: phone, email, beds, level, address.

data/reviewed-pairs.csv adds pairs a person confirmed although the sources
place them in different cities, each with its reason.

Candidates that share a name and region but fail a later step stay separate
and go to data/doh-philhealth-unmatched.csv with the reason.

Usage (after every new capture, before `mise run data:build`):
  mise run data:match
"""

from __future__ import annotations

import csv
import json
import re
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import yaml
from data_foundation.pipeline import build_config

sys.path.insert(0, str(Path(__file__).parent / "philhealth"))

from extract_lists import norm_text  # noqa: E402

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
# Includes official titles: "Island Garden City of Samal", "Science City of Muñoz".
CITY_NOISE = {"CITY", "OF", "THE", "MUNICIPALITY", "ISLAND", "GARDEN", "SCIENCE"}
CITY_SPELLINGS = {
    "STA": "SANTA",
    "STO": "SANTO",
    "GEN": "GENERAL",
    "OZAMIS": "OZAMIZ",
    "POZORUBIO": "POZORRUBIO",
    "PANGANTOCAN": "PANGANTUCAN",
}
ADDRESS_NOISE = {
    "ROAD",
    "AVENUE",
    "HIGHWAY",
    "NATIONAL",
    "STREET",
    "CITY",
    "BRGY",
    "BARANGAY",
    "POBLACION",
}
COLUMNS = [
    "primaryId",
    "secondaryId",
    "result",
    "name",
    "primaryPlace",
    "secondaryPlace",
]


def squash(value: str | None) -> str:
    return norm_text(value or "").replace(" ", "")


def city_words(value: str | None) -> set[str]:
    """City words that identify the place: no "(Capital)", no city titles.

    DOH's own export has lost every "\u00d1" to "?" or U+FFFD ("PARA?AQUE").
    """
    text = re.sub(r"\(.*?\)", "", value or "")
    words = norm_text(re.sub(r"[?\ufffd]", "N", text)).split()
    return {CITY_SPELLINGS.get(word, word) for word in words} - CITY_NOISE


def phone_tails(value: str | None) -> set[str]:
    """Last seven digits of each listed number, ignoring area-code styles."""
    numbers = (re.sub(r"\D", "", part) for part in re.split(r"[/;,]| or ", value or ""))
    return {number[-7:] for number in numbers if len(number) >= 7}


def address_words(*values: str | None) -> set[str]:
    words = set(norm_text(" ".join(value or "" for value in values)).split())
    return {word for word in words - ADDRESS_NOISE if len(word) > 3 or word.isdigit()}


def agreements(doh: dict, philhealth: dict) -> list[str]:
    """Fields, beyond name and place, on which both sources independently agree."""

    def same(field: str) -> bool:
        return bool(doh[field]) and squash(str(doh[field])) == squash(
            str(philhealth[field])
        )

    checks = {
        "phone": bool(phone_tails(doh["phone"]) & phone_tails(philhealth["phone"])),
        "email": same("email"),
        "beds": same("bedCapacity"),
        "level": same("serviceCapability"),
        "address": bool(
            address_words(doh["address"], doh["barangay"])
            & address_words(philhealth["address"])
        ),
    }
    return [field for field, agrees in checks.items() if agrees]


def category_of(doh: dict) -> str:
    return "hospital" if doh["facilityType"] == "Hospital" else "animal-bite"


def match(
    records: list[dict], reviewed: dict[str, str]
) -> tuple[list[dict], list[dict]]:
    """Return (crosswalk rows, unmatched candidate rows)."""
    ids = {record["facilityId"] for record in records}
    stale = [pair for pair in reviewed.items() if not ids.issuperset(pair)]
    if stale:
        raise SystemExit(f"reviewed-pairs.csv names unknown facilities: {stale}")
    philhealth: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for record in records:
        if record["sourceId"].startswith("philhealth"):
            philhealth[squash(record["name"]), squash(record["region"])].append(record)

    accepted: list[tuple[dict, dict]] = []
    unmatched: list[dict] = []

    def row(doh: dict, other: dict, result: str) -> dict:
        return {
            "primaryId": doh["facilityId"],
            "secondaryId": other["facilityId"],
            "result": result,
            "name": doh["name"],
            "primaryPlace": f"{doh['cityMunicipality']}, {doh['province']}",
            "secondaryPlace": f"{other['cityMunicipality']}, {other['province']}",
        }

    for doh in records:
        if doh["sourceId"].startswith("philhealth"):
            continue
        candidates = philhealth.get((squash(doh["name"]), squash(doh["region"])), [])
        city = city_words(doh["cityMunicipality"])
        local = [
            other
            for other in candidates
            if city and city <= city_words(other["cityMunicipality"])
        ]
        listed = [
            other
            for other in local
            if category_of(doh) in (other["categories"] or "").split("|")
        ]
        if len(listed) > 1:
            province = squash(doh["province"])
            nearest = [o for o in listed if squash(o["province"]) == province]
            listed = nearest if len(nearest) == 1 else listed
        if doh["facilityId"] in reviewed:
            confirmed = reviewed[doh["facilityId"]]
            listed = [o for o in candidates if o["facilityId"] == confirmed]
        if len(listed) == 1:
            accepted.append((doh, listed[0]))
        else:
            reason = (
                "several matches"
                if listed
                else f"not listed under {category_of(doh)}"
                if local
                else "city differs"
            )
            unmatched += [
                row(doh, other, reason) for other in listed or local or candidates
            ]

    claims = Counter(other["facilityId"] for _, other in accepted)
    crosswalk: list[dict] = []
    for doh, other in accepted:
        agreed = agreements(doh, other)
        if claims[other["facilityId"]] > 1:
            unmatched.append(row(doh, other, "several matches"))
        elif not agreed:
            unmatched.append(row(doh, other, "nothing else agrees"))
        else:
            crosswalk.append(row(doh, other, "|".join(agreed)))

    def order(entry: dict) -> tuple[str, str]:
        return entry["primaryId"], entry["secondaryId"]

    return sorted(crosswalk, key=order), sorted(unmatched, key=order)


def unmerged_records() -> list[dict]:
    """Build the registry from the same captures, without the crosswalk."""
    config = yaml.safe_load((DATA_DIR / "build.yml").read_text(encoding="utf-8"))
    config.pop("crosswalk", None)
    config["mapping"] = str(DATA_DIR / config["mapping"])
    for source in config["sources"]:
        for key in ("receiptPath", "csvPath"):
            source[key] = str(DATA_DIR / source[key])
    with tempfile.TemporaryDirectory() as scratch:
        config["outputDir"] = scratch
        config_path = Path(scratch) / "build.yml"
        config_path.write_text(yaml.safe_dump(config), encoding="utf-8")
        build_config(config_path)
        built = Path(scratch) / config["artifacts"]["json"]
        return json.loads(built.read_text(encoding="utf-8"))


def write_csv(path: Path, rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    with (DATA_DIR / "reviewed-pairs.csv").open(encoding="utf-8", newline="") as handle:
        reviewed = {r["primaryId"]: r["secondaryId"] for r in csv.DictReader(handle)}
    crosswalk, unmatched = match(unmerged_records(), reviewed)
    write_csv(DATA_DIR / "doh-philhealth-crosswalk.csv", crosswalk)
    write_csv(DATA_DIR / "doh-philhealth-unmatched.csv", unmatched)
    print(
        f"matched {len(crosswalk)} pairs; left separate: {dict(Counter(r['result'] for r in unmatched))}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
