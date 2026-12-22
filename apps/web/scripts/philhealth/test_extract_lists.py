"""Merge and completeness rules of the PhilHealth list extractor."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import capture_lists
import extract_lists as ex


def row(list_slug: str, number: int, **fields: str) -> ex.ParsedRow:
    values = {name: "" for name in ex.ParsedRow.__dataclass_fields__}
    values |= {
        "list_slug": list_slug,
        "row_number": str(number),
        "name": "SAN ROQUE CLINIC",
        "region_raw": "REGION IV-A (CALABARZON)",
        "province_raw": "LAGUNA",
        "municipality": "PILA",
        "street": "RIZAL ST.",
        "sec": "P",
        "expire": "12/31/2026",
    }
    return ex.ParsedRow(**(values | fields))


def merged(*rows: ex.ParsedRow) -> dict[str, dict]:
    records, _ = ex.merge_rows(list(rows))
    assert len({record["facilityId"] for record in records}) == len(records)
    return {record["facilityId"]: record for record in records}


def test_one_facility_across_lists_becomes_one_record() -> None:
    (record,) = merged(
        row("maternity", 1), row("antenatal", 9), row("postpartum", 4)
    ).values()
    assert record["categories"] == "maternity|antenatal|postpartum"
    assert "-" not in record["facilityId"]


def test_branches_repeated_in_one_list_merge_by_street_address() -> None:
    records = merged(
        row("maternity", 1),
        row("maternity", 2, street="MABINI ST."),
        row("antenatal", 1, street="Rizal St"),
        row("antenatal", 2, street="MABINI ST."),
    )
    assert sorted(record["categories"] for record in records.values()) == [
        "maternity|antenatal",
        "maternity|antenatal",
    ]


def test_branch_ids_do_not_depend_on_row_order() -> None:
    before = merged(row("maternity", 1), row("maternity", 2, street="MABINI ST."))
    after = merged(
        row("maternity", 1, street="AGUINALDO ST."),
        row("maternity", 2, street="MABINI ST."),
        row("maternity", 3),
    )
    for facility_id, record in before.items():
        assert after[facility_id]["address"] == record["address"]


def test_rows_one_list_repeats_with_different_facts_are_kept_apart_and_reported() -> (
    None
):
    records, stats = ex.merge_rows(
        [row("dental", 1), row("dental", 2, phone="09171234567"), row("yakap", 1)]
    )
    assert len(records) == 3
    assert stats["unmerged"] == ["SAN ROQUE CLINIC (PILA): 3 rows"]
    assert stats["printedTwice"] == []


def test_the_same_row_printed_twice_does_not_stop_a_merge() -> None:
    records, stats = ex.merge_rows(
        [
            row("dental", 1, phone="0919-000-1504"),
            row("dental", 2, phone="09190001504", street="RIZAL ST"),
            row("yakap", 1),
        ]
    )
    assert [set(record["categories"].split("|")) for record in records] == [
        {"dental", "yakap"}
    ]
    assert stats["printedTwice"] == ["#2 SAN ROQUE CLINIC"]


def test_a_gap_in_the_printed_numbering_or_a_missing_province_is_a_problem() -> None:
    diag = {"file": "x.pdf", "skipped_rows": []}
    assert ex.check_complete([row("dental", 1), row("dental", 2)], diag) == []
    assert ex.check_complete([row("dental", 1), row("dental", 3)], diag)
    assert ex.check_complete([row("dental", 1, province_raw="")], diag)


def table(
    rows: list[list[str]], tops: list[float], header: dict[str, int]
) -> ex.PageTable:
    return ex.PageTable(rows, tops, header)


def test_overflow_columns_join_only_when_the_row_grid_matches() -> None:
    left = [table([["1", "A"]], [90.0], {"row": 0, "name": 1})]
    ex._join_wide_page(
        left, [table([["12/31/2026", "G"]], [90.4], {"expire": 0, "sec": 1})], "p"
    )
    assert left[0].rows == [["1", "A", "12/31/2026", "G"]]
    assert left[0].header == {"row": 0, "name": 1, "expire": 2, "sec": 3}

    left = [table([["1", "A"]], [90.0], {"row": 0, "name": 1})]
    with pytest.raises(ex.LayoutError):
        ex._join_wide_page(
            left, [table([["", "G"]], [120.0], {"expire": 0, "sec": 1})], "p"
        )


def test_prior_capture_time_is_kept_only_for_unchanged_pdfs(tmp_path: Path) -> None:
    pdf = tmp_path / "a.pdf"
    pdf.write_bytes(b"original")
    receipt = tmp_path / "receipt.json"
    entry = {"path": "a.pdf", "sha256": ex.hashlib.sha256(b"original").hexdigest()}
    receipt.write_text(
        json.dumps({"retrievedAt": "2026-11-09T22:46:06Z", "files": [entry]})
    )
    assert ex.prior_retrieved_at(receipt, [pdf]) == "2026-11-09T22:46:06Z"
    pdf.write_bytes(b"changed")
    with pytest.raises(SystemExit):
        ex.prior_retrieved_at(receipt, [pdf])


def test_philhealth_regions_never_inherit_the_nhfr_misspellings() -> None:
    assert not [
        name
        for name in ex.REGION_MAP.values()
        if "BAR ZON" in name or "TRA TIVE" in name
    ]


def test_capture_accepts_new_dates_but_not_a_changed_set_of_lists() -> None:
    names = [f"{stem}_013127.pdf" for _, stem, _ in ex.LISTS]
    assert capture_lists.unexpected(names) == []
    assert capture_lists.unexpected(names[1:] + ["NEWLIST_013127.pdf"]) == [
        "new list: NEWLIST_013127.pdf",
        "no longer linked: HOSP",
    ]
    assert capture_lists.unexpected([*names, "HOSP.pdf"]) == ["linked twice: HOSP"]


def test_double_encoded_text_is_decoded_back() -> None:
    assert ex.join_text_cell("LAS PI\u00c3\u2018AS\nCITY") == "LAS PI\u00d1AS CITY"
    assert ex.join_text_cell("LAS PI\u00d1AS") == "LAS PI\u00d1AS"
    assert ex.join_email_cell("do\u00c3\u00b1a@mail.com") == "do\u00f1a@mail.com"


def test_unknown_broken_characters_stop_the_run() -> None:
    assert ex.broken_characters([row("yakap", 1, name="PI\u00d1AS")]) == []
    assert len(ex.broken_characters([row("yakap", 2, street="PI\u00c3\u0178AS")])) == 1
