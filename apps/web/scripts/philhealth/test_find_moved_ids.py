"""An id that changed redirects; a facility that left does not."""

import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "find_moved_ids", Path(__file__).parent.parent / "find-moved-ids.py"
)
assert spec and spec.loader
find = importlib.util.module_from_spec(spec)
spec.loader.exec_module(find)


def record(facility_id: str, address: str) -> dict:
    place = {"name": "GENERIKA", "region": "NCR", "province": "RIZAL"}
    return {
        "facilityId": facility_id,
        "cityMunicipality": "CAINTA",
        "address": address,
        **place,
    }


def test_only_an_unchanged_facility_moves() -> None:
    before = [record("PH1", "1 A ST."), record("PH2", "2 B ST."), record("PH3", "")]
    now = [record("PH1-A", "1 A ST"), record("PH9", "9 C ST."), record("PH8", "")]
    assert find.moved_ids(before, now, {}, {}) == {"PH1": "PH1-A"}


def test_earlier_moves_follow_later_ones_and_drop_dead_ends() -> None:
    before = [record("PH1-A", "1 A ST."), record("PH5", "5 D ST.")]
    now = [record("PH1", "1 A ST."), record("DOH5", "OTHER")]
    known = {"PH0": "PH1-A", "PH4": "PH5", "PH6": "GONE", "PH1": "PH1-A"}
    moves = find.moved_ids(before, now, {"PH5": "DOH5"}, known)
    assert moves == {"PH1-A": "PH1", "PH0": "PH1", "PH4": "DOH5"}
