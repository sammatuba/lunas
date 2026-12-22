#!/usr/bin/env python3
"""Extract the PhilHealth accredited-facility lists into one CSV.

Source: https://www.philhealth.gov.ph/partners/providers/facilities/accredited/
Every list PDF linked from that index page is parsed (ruled-table extraction),
validated, and merged into one row per facility so that a facility accredited
under several packages (e.g. a hospital that is also an animal bite package
provider and a YAKAP clinic) becomes one record carrying all its categories.

Identity policy (documented for the receipt):
- The PhilHealth lists record no facility identifiers, so a deterministic id
  is derived from the normalized facility name + municipality + province
  (PH + 10 hex chars of sha1). Rows in different lists that share that key are
  the same facility and merge. When one list repeats a key (possible
  branches), that key's rows merge only where the street address also matches,
  and the id gains a suffix derived from that address. An address one list
  still repeats with different facts is never merged: its rows stay separate
  and are numbered. The same row printed twice counts once and is reported.
- Core fields of a merged record come from the highest-priority list that
  records them (priority: the facility-class lists first, program lists last).
  Every parsed row (before merging) is preserved in rows.csv for review.
- The index page stopped linking a Birthing Homes list in 2026 (its last
  address returned a 404), so that list is recorded as unavailable at source.

Usage:
    uv run --with pdfplumber python extract_lists.py \
        --pdfs-dir <dir with the 26 PDFs> --out-dir <new raw capture dir> \
        [--prior-receipt <receipt.json>] [--scan]

--prior-receipt names what the PDFs were captured as (capture.json, or an
earlier receipt.json): every PDF must match its hash there, and its
retrievedAt is kept.
Each list numbers its rows, so a run whose parsed rows are not exactly 1..N
fails before anything is written.

--scan prints every distinct section line (region/province headers) found so
the vocabulary below can be verified against the source before a full run.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


INDEX_URL = (
    "https://www.philhealth.gov.ph/partners/providers/facilities/accredited/"
)


def norm_text(value: str) -> str:
    """Uppercase, strip accents and punctuation, collapse whitespace."""
    decomposed = unicodedata.normalize("NFKD", value or "")
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^A-Za-z0-9\s]", " ", stripped.upper())
    return re.sub(r"\s+", " ", cleaned).strip()


# (slug, file name without its date, display class). List order = priority: the most facility-class
# lists first, program/package lists last. The first list a facility appears
# in (by this order) provides its facilityType label.
LISTS = [
    ("hospital", "HOSP", "Hospital"),
    ("dialysis", "FDC", "Freestanding Dialysis Clinic"),
    ("animal-bite", "ABPP", "Animal Bite Package Provider"),
    ("maternity", "MCC", "Maternity Care Clinic"),
    ("ambulatory-surgery", "ASC", "Ambulatory Surgical Clinic"),
    ("cancer-treatment", "CTF", "Cancer Treatment Facility"),
    ("hiv-treatment", "OHAT", "HIV Treatment Hub"),
    ("drug-rehab", "DATRC", "Drug Abuse Treatment and Rehabilitation Center"),
    ("tb-dots", "DOTS", "TB-DOTS Center"),
    ("covid-testing", "COVIDLAB", "COVID-19 Testing Laboratory"),
    ("dental", "DENTAL", "Oral Health Benefit Package Provider"),
    ("optometry", "OPTO", "Optometry Benefit Package Provider"),
    ("pelvic-ultrasound", "EMCB-PUTZ", "Pelvic Ultrasound Provider"),
    ("antenatal", "EMCB-ANTE", "Antenatal Ultrasound Provider"),
    ("transvaginal-ultrasound", "EMCB-TVU", "Transvaginal Ultrasound Provider"),
    ("postpartum", "EMCB-PPARTUM", "Postpartum Ultrasound Provider"),
    ("clinical-laboratory", "EMCB-LAB", "Clinical Laboratory"),
    ("cancer-screening", "CancerScreening", "Cancer Screening Test Provider"),
    ("family-planning", "FP", "Family Planning Provider"),
    ("malaria", "OMP", "Outpatient Malaria Package Provider"),
    ("malnutrition", "SAM", "Severe Acute Malnutrition Package Provider"),
    ("community-isolation", "CIU", "Community Isolation Unit"),
    ("covid-home-care", "CHIBP", "COVID-19 Home Isolation Benefit Package Provider"),
    ("ambulance", "AMBU", "Ambulance Service Provider"),
    ("gamot", "GAMOT", "GAMOT Package Provider"),
    ("yakap", "YAKAP", "YAKAP Clinic"),
]


def list_stem(filename: str) -> str:
    """HOSP_093026.pdf -> HOSP: PhilHealth dates most of its file names."""
    return re.sub(r"(_\d{6})?\.pdf$", "", filename, flags=re.IGNORECASE)


# The December 2026 YAKAP and GAMOT lists print UTF-8 bytes as Windows-1252
# ("LAS PI\u00c3\u2018AS"). Exactly these forms occur, and decoding them back is lossless.
DOUBLE_ENCODED = re.compile("\u00c3[\u2018\u00b1]|\u00e2\u20ac\u2122")



def decode_back(text: str) -> str:
    return DOUBLE_ENCODED.sub(lambda m: m.group().encode("cp1252").decode(), text)


def broken_characters(rows: list[ParsedRow]) -> list[str]:
    """Rows still holding a sign of broken encoding decode_back does not know."""
    return [
        f"{row.list_file}#{row.row_number}: broken characters in {value!r}"
        for row in rows
        for value in vars(row).values()
        if isinstance(value, str) and re.search("[\u00c3\u00e2\ufffd]", value)
    ]


LIST_PRIORITY = {slug: i for i, (slug, _, _) in enumerate(LISTS)}

# PhilHealth region header -> the correctly spelled NHFR region name. NHFR's
# hospital capture misspells three of these; PhilHealth does not, so its rows
# never inherit the typo (consumers group spellings by canonical region).
# NEGROS ISLAND REGION has no NHFR equivalent in the current capture and is
# kept verbatim.
REGION_MAP = {
    "CORDILLERA ADMINISTRATIVE REGION": "CORDILLERA ADMINISTRATIVE REGION (CAR)",
    "NATIONAL CAPITAL REGION": "NATIONAL CAPITAL REGION (NCR)",
    "NATIONAL CAPITAL REGION & RIZAL": "NATIONAL CAPITAL REGION (NCR)",
    "ILOCOS REGION": "REGION I (ILOCOS REGION)",
    "REGION I": "REGION I (ILOCOS REGION)",
    "CAGAYAN VALLEY": "REGION II (CAGAYAN VALLEY)",
    "REGION II": "REGION II (CAGAYAN VALLEY)",
    "CENTRAL LUZON": "REGION III (CENTRAL LUZON)",
    "REGION III": "REGION III (CENTRAL LUZON)",
    "CALABARZON": "REGION IV-A (CALABARZON)",
    "REGION IV-A": "REGION IV-A (CALABARZON)",
    "MIMAROPA": "REGION IV-B (MIMAROPA)",
    "REGION IV-B": "REGION IV-B (MIMAROPA)",
    "BICOL REGION": "REGION V (BICOL REGION)",
    "REGION V": "REGION V (BICOL REGION)",
    "WESTERN VISAYAS": "REGION VI (WESTERN VISAYAS)",
    "REGION VI": "REGION VI (WESTERN VISAYAS)",
    "CENTRAL VISAYAS": "REGION VII (CENTRAL VISAYAS)",
    "REGION VII": "REGION VII (CENTRAL VISAYAS)",
    "EASTERN VISAYAS": "REGION VIII (EASTERN VISAYAS)",
    "REGION VIII": "REGION VIII (EASTERN VISAYAS)",
    "ZAMBOANGA PENINSULA": "REGION IX (ZAMBOANGA PENINSULA)",
    "REGION IX": "REGION IX (ZAMBOANGA PENINSULA)",
    "NORTHERN MINDANAO": "REGION X (NORTHERN MINDANAO)",
    "REGION X": "REGION X (NORTHERN MINDANAO)",
    "DAVAO REGION": "REGION XI (DAVAO REGION)",
    "REGION XI": "REGION XI (DAVAO REGION)",
    "SOCCSKSARGEN": "REGION XII (SOCCSKSARGEN)",
    "REGION XII": "REGION XII (SOCCSKSARGEN)",
    "CARAGA": "REGION XIII (CARAGA)",
    "CARAGA REGION": "REGION XIII (CARAGA)",
    "REGION XIII": "REGION XIII (CARAGA)",
    "AUTONOMOUS REGION IN MUSLIM MINDANAO": "AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)",
    "BANGSAMORO AUTONOMOUS REGION IN MUSLIM MINDANAO": "AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)",
    "BANGSAMORO AUTONOMOUS REGION OF MUSLIM MINDANAO": "AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)",
    "NEGROS ISLAND REGION": "NEGROS ISLAND REGION",
}
REGION_LOOKUP = {norm_text(k): v for k, v in REGION_MAP.items()}

# Province-header variants that need canonicalization beyond the generic
# rules (strip 'PROVINCE OF '/' PROVINCE', treat '* CITY'/'CITY OF *' as
# province-level city groupings).
PROVINCE_CANON = {
    "WESTERN SAMAR": "SAMAR",
}

# Province-level section headers: provinces, province-equivalent
# highly-urbanized city groupings, and the NCR cities.
PROVINCES = [
    "ABRA", "AGUSAN DEL NORTE", "AGUSAN DEL SUR", "AKLAN", "ALBAY", "ANTIQUE",
    "APAYAO", "AURORA", "BASILAN", "BATAAN", "BATANES", "BATANGAS", "BENGUET",
    "BILIRAN",
    "BOHOL", "BUKIDNON", "BULACAN", "CAGAYAN", "CAMARINES NORTE",
    "CAMARINES SUR", "CAMIGUIN", "CAPIZ", "CATANDUANES", "CAVITE", "CEBU",
    "COMPOSTELA VALLEY", "DAVAO DE ORO", "DAVAO DEL NORTE", "DAVAO DEL SUR",
    "DAVAO OCCIDENTAL", "DAVAO ORIENTAL", "DINAGAT ISLANDS", "EASTERN SAMAR",
    "GUIMARAS", "IFUGAO", "ILOCOS NORTE", "ILOCOS SUR", "ILOILO", "ISABELA",
    "KALINGA", "LA UNION", "LAGUNA", "LANAO DEL NORTE", "LANAO DEL SUR",
    "LEYTE", "MAGUINDANAO", "MAGUINDANAO DEL NORTE", "MAGUINDANAO DEL SUR",
    "MARINDUQUE", "MASBATE", "MISAMIS OCCIDENTAL", "MISAMIS ORIENTAL",
    "MOUNTAIN PROVINCE", "NEGROS OCCIDENTAL", "NEGROS ORIENTAL",
    "NORTHERN SAMAR", "NUEVA ECIJA", "NUEVA VIZCAYA", "OCCIDENTAL MINDORO",
    "ORIENTAL MINDORO", "PALAWAN", "PAMPANGA", "PANGASINAN", "QUEZON",
    "QUIRINO", "RIZAL", "ROMBLON", "SAMAR", "SARANGANI", "SIQUIJOR",
    "SORSOGON", "SOUTH COTABATO", "SOUTHERN LEYTE", "SULTAN KUDARAT", "SULU",
    "SURIGAO DEL NORTE", "SURIGAO DEL SUR", "TARLAC", "TAWI-TAWI", "ZAMBALES",
    "ZAMBOANGA DEL NORTE", "ZAMBOANGA DEL SIBUGAY", "ZAMBOANGA DEL SUR",
    "ZAMBOANGA SIBUGAY",
    "NORTH COTABATO", "COTABATO", "SHARIFF KABUNSUAN",
    # province-equivalent HUC groupings
    "BAGUIO CITY", "CEBU CITY", "DAVAO CITY", "ILOILO CITY", "ZAMBOANGA CITY",
    "CAGAYAN DE ORO CITY", "GENERAL SANTOS CITY", "BUTUAN CITY",
    "ILIGAN CITY", "LEGAZPI CITY", "TACLOBAN CITY",
    # NCR cities (second-level grouping in the NCR section)
    "CALOOCAN CITY", "LAS PINAS CITY", "MAKATI CITY", "MALABON CITY",
    "MANDALUYONG CITY", "MANILA", "MANILA CITY", "MARIKINA CITY",
    "MUNTINLUPA CITY", "NAVOTAS CITY", "PARANAQUE CITY", "PASAY CITY",
    "PASIG CITY", "QUEZON CITY", "SAN JUAN CITY", "TAGUIG CITY",
    "VALENZUELA CITY", "PATEROS",
]
PROVINCE_LOOKUP = {norm_text(p) for p in PROVINCES}

DATE_RE = re.compile(r"^\d{1,2}/\d{1,2}/\d{4}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
ROW_NUM_RE = re.compile(r"^\d{1,5}$")

# Column-header label -> logical column (header text repeats on every page).
HEADER_ALIASES = {
    "NAME OF HEALTH FACILITY": "name",
    "BEDS": "beds",
    "CAT": "cat",
    "TEL_NO": "phone",
    "EMAIL": "email",
    "STREET": "street",
    "MUNICIPALITY": "municipality",
    "EXPIRE DATE": "expire",
    "SEC": "sec",
}


def join_email_cell(raw: str) -> str:
    """Reassemble the email cell: '/' and whitespace separate addresses, and
    long addresses wrap mid-token (PhilHealth renders the continuation with a
    space or newline). Walk the tokens, concatenating fragments until each
    becomes a complete address; completed addresses join with '; '."""
    tokens = re.sub(r"[/;,]+", " ", (raw or "")).split()
    if not tokens:
        return ""
    addresses: list[str] = []
    buffer = ""
    for token in tokens:
        candidate = buffer + token if buffer else token
        if EMAIL_RE.match(candidate) and "@" in token:
            addresses.append(candidate)
            buffer = ""
        elif "@" in token or not buffer:
            buffer = candidate if buffer or "@" in token else token
            if EMAIL_RE.match(buffer):
                addresses.append(buffer)
                buffer = ""
        else:
            buffer = candidate
    if buffer:
        addresses.append(re.sub(r"\s+", "", buffer))
    return decode_back("; ".join(addresses))


def join_text_cell(raw: str) -> str:
    text = re.sub(r"\s+", " ", (raw or "").replace("\n", " ")).strip()
    return decode_back(text)


@dataclass
class ParsedRow:
    list_slug: str
    list_file: str
    region_raw: str
    province_raw: str
    name: str
    beds: str
    cat: str
    phone: str
    email: str
    street: str
    municipality: str
    expire: str
    sec: str
    row_number: str
    updated_at: str

    @property
    def ownership(self) -> str:
        return {"G": "Government", "P": "Private"}.get(self.sec.strip().upper(), "")

    @property
    def identity_key(self) -> str:
        return "|".join(
            (
                norm_text(self.name),
                norm_text(self.municipality),
                norm_text(self.province_raw),
            )
        )


def classify_section(label: str) -> tuple[str, str] | None:
    """Return ('region', canonical) or ('province', verbatim) for a section
    line, or None when the vocabulary does not recognize it."""
    key = norm_text(label)
    if key in REGION_LOOKUP:
        return ("region", REGION_LOOKUP[key])
    if key in PROVINCE_CANON:
        return ("province", PROVINCE_CANON[key])
    if key.endswith(" CITY") or key.startswith("CITY OF "):
        return ("province", label)
    if key.startswith("PROVINCE OF "):
        return ("province", label[len("PROVINCE OF "):].strip())
    if key.endswith(" PROVINCE"):
        return ("province", label[: -len(" PROVINCE")].strip())
    if key in PROVINCE_LOOKUP:
        return ("province", label)
    return None


@dataclass
class PageTable:
    """One ruled table: cells and top edge per row, plus its column map."""

    rows: list[list[str | None]]
    tops: list[float]
    header: dict[str, int]


class LayoutError(ValueError):
    """The PDF is laid out in a way this parser cannot read faithfully."""


def _page_tables(page, where: str) -> list[PageTable]:
    """A page's ruled tables. A table can be split part-way down the page; the
    lower pieces repeat no header, so they take the page's own header, and only
    when they have the same number of columns."""
    tables: list[PageTable] = []
    header: dict[str, int] | None = None
    width = 0
    for table in page.find_tables():
        rows = table.extract()
        own = _header_map(rows)
        if own is not None:
            header, width = own, len(rows[0])
        elif header is None or len(rows[0]) != width:
            raise LayoutError(f"{where}: table has no column header")
        tables.append(PageTable(rows, [row.bbox[1] for row in table.rows], header))
    return tables


def _join_wide_page(left: list[PageTable], right: list[PageTable], where: str) -> None:
    """Append the columns of a list printed too wide for one page. The overflow
    page repeats the same grid, so rows pair by position on the page."""
    if [len(t.tops) for t in left] != [len(t.tops) for t in right] or any(
        abs(a - b) > 1
        for lt, rt in zip(left, right)
        for a, b in zip(lt.tops, rt.tops)
    ):
        raise LayoutError(f"{where}: overflow page does not line up with its rows")
    for lt, rt in zip(left, right):
        width = len(lt.rows[0])
        lt.header = lt.header | {k: width + i for k, i in rt.header.items()}
        lt.rows = [a + b for a, b in zip(lt.rows, rt.rows)]


def _lines_outside_tables(page) -> list[tuple[float, str]]:
    """Section headers a split table leaves outside its ruled pieces. Text below
    the last table counts only when it is a known section name; the rest of
    what is printed there is the page footer."""
    boxes = [table.bbox for table in page.find_tables()]
    lines = []
    for line in page.extract_text_lines(return_chars=False):
        middle = (line["top"] + line["bottom"]) / 2
        text = line["text"].strip()
        if not boxes or middle < boxes[0][1]:
            continue
        if any(top <= middle <= bottom for _, top, _, bottom in boxes):
            continue
        if middle < boxes[-1][3] or classify_section(text) is not None:
            lines.append((line["top"], text))
    return lines


def _read_pages(pdf, name: str) -> list[list[tuple[float, list, dict]]]:
    """Every page as (top, cells, header) rows in reading order."""
    pages = [
        (_page_tables(page, f"{name} page {number}"), page)
        for number, page in enumerate(pdf.pages, start=1)
    ]
    main = [entry for entry in pages if entry[0] and "name" in entry[0][0].header]
    overflow = [entry for entry in pages if entry[0] and "name" not in entry[0][0].header]
    if overflow:
        if pages != main + overflow or len(main) != len(overflow):
            raise LayoutError(f"{name}: overflow pages do not pair with list pages")
        for number, (entry, extra) in enumerate(zip(main, overflow), start=1):
            _join_wide_page(entry[0], extra[0], f"{name} page {number}")
    result = []
    for tables, page in main:
        rows = [
            (top, cells, table.header)
            for table in tables
            for top, cells in zip(table.tops, table.rows)
        ]
        header = tables[0].header
        blank = [""] * (len(tables[0].rows[0]) - 1)
        rows += [(top, [text, *blank], header) for top, text in _lines_outside_tables(page)]
        result.append(sorted(rows, key=lambda row: row[0]))
    return result


def check_complete(rows: list[ParsedRow], diag: dict) -> list[str]:
    """Problems that mean the parsed rows are not the whole printed list."""
    numbers = sorted(int(row.row_number) for row in rows if row.row_number)
    problems = [f"{diag['file']}: {entry}" for entry in diag["skipped_rows"]]
    if numbers != list(range(1, len(rows) + 1)):
        last = numbers[-1] if numbers else 0
        problems.append(f"{diag['file']}: parsed {len(rows)} rows, numbering ends at {last}")
    unplaced = [row.name for row in rows if not (row.region_raw and row.province_raw)]
    if unplaced:
        problems.append(
            f"{diag['file']}: {len(unplaced)} rows have no region or province, "
            f"first {unplaced[0]!r}"
        )
    return problems


def parse_pdf(path: Path, slug: str) -> tuple[list[ParsedRow], dict]:
    """Parse one list PDF into rows plus a diagnostics dict."""
    rows: list[ParsedRow] = []
    diag = {
        "file": path.name,
        "slug": slug,
        "pages": 0,
        "unmatched_sections": Counter(),
        "bad_emails": [],
        "bad_sec": [],
        "missing_muni": [],
        "bad_dates": [],
        "skipped_rows": [],
        "attached_continuations": 0,
        "updated_at": "",
    }
    region = ""
    province = ""
    last_row: ParsedRow | None = None
    import pdfplumber  # Only parsing needs it; the merge rules stay importable.

    with pdfplumber.open(path) as pdf:
        diag["pages"] = len(pdf.pages)
        for page in pdf.pages:
            text = page.extract_text() or ""
            match = re.search(r"Updated as of (\w+ \d{1,2}, \d{4})", text)
            if match:
                parsed = datetime.strptime(match.group(1), "%B %d, %Y")
                diag["updated_at"] = parsed.strftime("%Y-%m-%dT00:00:00Z")
                break
        for page_rows in _read_pages(pdf, path.name):
            for _, values, header_map in page_rows:
                cells = [(c or "").strip() for c in values]
                nonempty = [c for c in cells if c]
                if not nonempty or _is_header_row(cells):
                    continue

                def cell(logical: str) -> str:
                    idx = header_map.get(logical)
                    if idx is None or idx >= len(cells):
                        return ""
                    return cells[idx]

                # section line: a single nonempty cell that is not a data
                # value column (regions/provinces span the row)
                is_data_row = any(
                    cell(logical)
                    for logical in ("name", "expire", "sec", "phone", "email")
                )
                if not is_data_row and len(nonempty) == 1:
                    label = re.sub(r"\s+", " ", nonempty[0]).strip()
                    classified = classify_section(label)
                    if classified is not None:
                        kind, value = classified
                        if kind == "region":
                            region = value
                            province = ""
                        elif value:
                            province = value
                        continue
                    # a one-cell row that is not a section header: either
                    # a cell continuation the table splitter orphaned, or
                    # a section header that swallowed a neighboring
                    # fragment across a page break — decide per line
                    handled = False
                    for line in nonempty[0].split("\n"):
                        line = line.strip()
                        if not line:
                            continue
                        classified = classify_section(line)
                        if classified is not None:
                            kind, value = classified
                            if kind == "region":
                                region = value
                                province = ""
                            elif value:
                                province = value
                            handled = True
                            continue
                        if line.endswith(",") and last_row is not None:
                            current = last_row.street
                            if current.endswith(","):
                                last_row.street = f"{line} {current}".strip()
                            else:
                                last_row.street = f"{current} {line}".strip()
                            diag["attached_continuations"] += 1
                            handled = True
                            continue
                        diag["unmatched_sections"][line] += 1
                    if handled:
                        continue
                    diag["unmatched_sections"][label] += 1
                    continue
                if not is_data_row:
                    for value in nonempty:
                        diag["unmatched_sections"][value[:60]] += 1
                    continue

                name_idx = header_map.get("name")
                row_number = ""
                if name_idx and name_idx > 0:
                    candidate = cells[name_idx - 1]
                    if ROW_NUM_RE.match(candidate):
                        row_number = candidate
                row = ParsedRow(
                    list_slug=slug,
                    list_file=path.name,
                    region_raw=region,
                    province_raw=province,
                    name=join_text_cell(cell("name")),
                    beds=join_text_cell(cell("beds")),
                    cat=join_text_cell(cell("cat")),
                    phone=join_text_cell(cell("phone")),
                    email=join_email_cell(cell("email")),
                    street=join_text_cell(cell("street")),
                    municipality=join_text_cell(cell("municipality")),
                    expire=join_text_cell(cell("expire")),
                    sec=join_text_cell(cell("sec")),
                    row_number=row_number,
                    updated_at=diag["updated_at"],
                )
                if not row.name:
                    diag["skipped_rows"].append(
                        f"{path.name}: empty name, cells: {nonempty[:3]!r}"
                    )
                    continue
                rows.append(row)
                last_row = row
                tag = f"{path.name}#{row.row_number or len(rows)}"
                if row.email and ";" not in row.email and not EMAIL_RE.match(row.email):
                    diag["bad_emails"].append(f"{tag}: {row.email!r}")
                if "sec" in header_map and row.sec.strip().upper() not in ("G", "P"):
                    diag["bad_sec"].append(f"{tag}: {row.sec!r}")
                if not row.municipality:
                    diag["missing_muni"].append(f"{tag}: {row.name!r}")
                if "expire" in header_map and not DATE_RE.match(row.expire):
                    diag["bad_dates"].append(f"{tag}: {row.expire!r}")
    return rows, diag


def _is_header_row(cells: list[str]) -> bool:
    """A header row names the facility column, or (on the overflow page of a
    wide list) holds nothing but known column labels."""
    labels = [re.sub(r"\s+", " ", c).strip().upper() for c in cells if c]
    return any("NAME OF HEALTH FACILITY" in label for label in labels) or (
        bool(labels) and all(label in HEADER_ALIASES for label in labels)
    )


def _header_map(cells_rows: list[list[str | None]]) -> dict[str, int] | None:
    for cells in cells_rows:
        if _is_header_row([(c or "").strip() for c in cells]):
            mapping: dict[str, int] = {}
            for idx, raw in enumerate(cells):
                label = re.sub(r"\s+", " ", (raw or "").strip()).upper()
                if label in HEADER_ALIASES:
                    mapping[HEADER_ALIASES[label]] = idx
            return mapping
    return None


def facility_id(key: str) -> str:
    return "PH" + hashlib.sha1(key.encode("utf-8")).hexdigest()[:10].upper()


def _iso_date(value: str) -> str:
    try:
        return datetime.strptime(value, "%m/%d/%Y").strftime("%Y-%m-%d")
    except ValueError:
        return ""


def _record(primary: ParsedRow, rows: list[ParsedRow], suffix: str) -> dict:
    """Build one output record; per-category facts accumulate from all rows."""
    ordered = sorted(rows, key=lambda r: LIST_PRIORITY[r.list_slug])
    slugs = sorted({r.list_slug for r in rows}, key=lambda s: LIST_PRIORITY[s])
    expiries: dict[str, str] = {}
    for row in rows:
        iso = _iso_date(row.expire)
        if iso and (row.list_slug not in expiries or iso < expiries[row.list_slug]):
            expiries[row.list_slug] = iso
    accreditations = "; ".join(
        f"{slug} {expiries[slug]}" for slug in slugs if slug in expiries
    )
    beds = next((r.beds for r in ordered if r.beds.isdigit()), "")
    cat = next((r.cat for r in ordered if r.cat), "")
    return {
        "facilityId": facility_id(primary.identity_key) + suffix,
        "name": primary.name,
        "facilityType": next(
            (cls for slug, _, cls in LISTS if slug in slugs),
            "",
        ),
        "ownership": next((r.ownership for r in ordered if r.ownership), ""),
        "region": next((r.region_raw for r in ordered if r.region_raw), ""),
        "province": next((r.province_raw for r in ordered if r.province_raw), ""),
        "cityMunicipality": next(
            (r.municipality for r in ordered if r.municipality), ""
        ),
        "barangay": "",
        "address": next((r.street for r in ordered if r.street), ""),
        "latitude": "",
        "longitude": "",
        "phone": next((r.phone for r in ordered if r.phone), ""),
        "sourceUpdatedAt": next(
            (r.updated_at for r in ordered if r.updated_at), ""
        ),
        "email": next((r.email for r in ordered if r.email), ""),
        "serviceCapability": cat,
        "bedCapacity": beds,
        "categories": "|".join(slugs),
        "accreditationExpiries": accreditations,
    }


def _facts(row: ParsedRow) -> tuple[str, ...]:
    """What a row states, ignoring its number and how it is punctuated."""
    worded = (row.name, row.municipality, row.province_raw, row.street, row.phone, row.cat)
    return (
        row.list_slug,
        *(norm_text(value).replace(" ", "") for value in worded),
        row.email.lower(),
        row.beds,
        row.expire,
        row.sec,
    )


def _list_repeats(rows: list[ParsedRow]) -> bool:
    """Whether one list has several rows here that state different facts. The
    same row printed twice is one accreditation, not a second branch."""
    return len({row.list_slug for row in rows}) < len({_facts(row) for row in rows})


def merge_rows(all_rows: list[ParsedRow]) -> tuple[list[dict], dict]:
    """Merge parsed rows into one record per facility identity.

    A key that one list repeats may name several branches, so its rows merge
    only where the street address matches too. The id suffix comes from that
    address, never from row order, so a refreshed list cannot hand an id to a
    different branch. Rows a list repeats at one address stay separate.
    """
    by_key: dict[str, list[ParsedRow]] = defaultdict(list)
    for row in all_rows:
        by_key[row.identity_key].append(row)

    merged: list[dict] = []
    split_keys = 0
    unmerged: list[str] = []
    seen: set[tuple[str, ...]] = set()
    printed_twice: list[str] = []
    for row in all_rows:
        facts = _facts(row)
        if facts in seen:
            printed_twice.append(f"{row.list_file}#{row.row_number} {row.name}")
        seen.add(facts)
    for rows in by_key.values():
        rows.sort(key=lambda r: (LIST_PRIORITY[r.list_slug], int(r.row_number or 0)))
        if not _list_repeats(rows):
            merged.append(_record(rows[0], rows, ""))
            continue
        split_keys += 1
        by_street: dict[str, list[ParsedRow]] = defaultdict(list)
        for row in rows:
            by_street[norm_text(row.street)].append(row)
        for street, branch in by_street.items():
            suffix = "-" + hashlib.sha1(street.encode("utf-8")).hexdigest()[:6].upper()
            if street and not _list_repeats(branch):
                merged.append(_record(branch[0], branch, suffix))
                continue
            unmerged.append(f"{branch[0].name} ({branch[0].municipality}): {len(branch)} rows")
            merged.extend(
                _record(row, [row], f"{suffix}-{number}")
                for number, row in enumerate(branch, start=1)
            )
    merged.sort(key=lambda record: record["facilityId"])
    stats = {
        "parsedRows": len(all_rows),
        "mergedFacilities": len(merged),
        "splitKeys": split_keys,
        "unmerged": unmerged,
        "printedTwice": printed_twice,
    }
    return merged, stats


def prior_retrieved_at(receipt_path: Path, pdf_files: list[Path]) -> str:
    """The original capture time, once every PDF is proven to be that capture."""
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    recorded = {entry["path"]: entry["sha256"] for entry in receipt["files"]}
    for path in pdf_files:
        if recorded.get(path.name) != hashlib.sha256(path.read_bytes()).hexdigest():
            raise SystemExit(f"{path.name} does not match {receipt_path}")
    return receipt["retrievedAt"]


def write_receipt(
    out_dir: Path,
    pdf_files: list[Path],
    notes: str,
    missing: list[str],
    retrieved_at: str | None,
) -> None:
    """Receipt covers the captured PDFs and the derived all.csv (sha256)."""

    def digest(path: Path) -> dict:
        data = path.read_bytes()
        return {
            "path": path.name,
            "sha256": hashlib.sha256(data).hexdigest(),
            "bytes": len(data),
        }

    files = sorted((digest(p) for p in pdf_files), key=lambda e: e["path"])
    files.append(digest(out_dir / "all.csv"))
    combined = hashlib.sha256()
    for entry in sorted(f["sha256"] for f in files):
        combined.update(bytes.fromhex(entry))
    receipt = {
        "sourceId": "philhealth-accredited",
        "sourceUrl": INDEX_URL,
        "retrievedAt": retrieved_at
        or datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z"),
        "sha256": combined.hexdigest(),
        "files": files,
        "license": (
            "Official PhilHealth publication (public government information); "
            "no explicit license statement on the source page — republished "
            "with attribution and source links on the provenance page"
        ),
        "notes": notes,
    }
    (out_dir / "receipt.json").write_text(
        json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    if missing:
        (out_dir / "missing-at-source.txt").write_text(
            "\n".join(missing) + "\n", encoding="utf-8"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdfs-dir", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument("--prior-receipt", type=Path)
    parser.add_argument("--scan", action="store_true")
    args = parser.parse_args()

    all_rows: list[ParsedRow] = []
    all_diag: list[dict] = []
    missing: list[str] = []
    captured: list[Path] = []
    slugs: list[str] = []
    for slug, stem, _ in LISTS:
        found = [p for p in args.pdfs_dir.glob("*.pdf") if list_stem(p.name) == stem]
        if len(found) > 1:
            raise SystemExit(f"more than one {stem} list in {args.pdfs_dir}")
        if not found:
            missing.append(f"{stem} ({slug}) — not captured")
            print(f"MISSING  {stem}", file=sys.stderr)
            continue
        captured.extend(found)
        slugs.append(slug)
    with ProcessPoolExecutor(max_workers=6) as pool:
        parsed = list(pool.map(parse_pdf, captured, slugs))
    for slug, (rows, diag) in zip(slugs, parsed):
        all_rows.extend(rows)
        all_diag.append(diag)
        print(
            f"{slug:<24} {len(rows):>5} rows  "
            f"unmatched-sections: {sum(diag['unmatched_sections'].values())}  "
            f"attached: {diag['attached_continuations']}  "
            f"bad-email: {len(diag['bad_emails'])}  "
            f"bad-sec: {len(diag['bad_sec'])}  "
            f"no-muni: {len(diag['missing_muni'])}  "
            f"bad-date: {len(diag['bad_dates'])}  "
            f"skipped: {len(diag['skipped_rows'])}",
            file=sys.stderr,
        )

    if args.scan:
        sections: Counter = Counter()
        for diag in all_diag:
            sections.update(diag["unmatched_sections"])
        for label, count in sorted(sections.items()):
            print(f"{count:>4}  {label}")
        return 0

    for diag in all_diag:
        for label, count in diag["unmatched_sections"].items():
            print(f"UNMATCHED SECTION {diag['file']}: {label!r} x{count}", file=sys.stderr)
        for bad in diag["bad_emails"][:5]:
            print(f"BAD EMAIL {bad}", file=sys.stderr)
        for bad in diag["bad_sec"][:5]:
            print(f"BAD SEC {bad}", file=sys.stderr)
        for bad in diag["bad_dates"][:5]:
            print(f"BAD DATE {bad}", file=sys.stderr)
        for bad in diag["skipped_rows"][:5]:
            print(f"SKIPPED {bad}", file=sys.stderr)
        if diag["missing_muni"]:
            print(
                f"NO MUNI {diag['file']}: {len(diag['missing_muni'])} rows; "
                f"first: {diag['missing_muni'][:3]}",
                file=sys.stderr,
            )

    problems = [
        problem
        for diag in all_diag
        for problem in check_complete(
            [row for row in all_rows if row.list_slug == diag["slug"]], diag
        )
    ]
    problems += broken_characters(all_rows)
    if problems:
        print("INCOMPLETE — nothing written:", *problems, sep="\n  ", file=sys.stderr)
        return 1
    retrieved_at = (
        prior_retrieved_at(args.prior_receipt, captured) if args.prior_receipt else None
    )

    merged, stats = merge_rows(all_rows)
    print(
        f"parsed={stats['parsedRows']} merged={stats['mergedFacilities']} "
        f"split-by-address={stats['splitKeys']}",
        *(f"\n  UNMERGED {entry}" for entry in stats["unmerged"]),
        *(f"\n  PRINTED TWICE {entry}" for entry in stats["printedTwice"]),
        file=sys.stderr,
    )

    args.out_dir.mkdir(parents=True, exist_ok=True)
    fields = [
        "facilityId", "name", "facilityType", "ownership", "region",
        "province", "cityMunicipality", "barangay", "address", "latitude",
        "longitude", "phone", "sourceUpdatedAt", "email",
        "serviceCapability", "bedCapacity", "categories",
        "accreditationExpiries",
    ]
    with (args.out_dir / "all.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(merged)

    row_fields = [
        "list_slug", "list_file", "region_raw", "province_raw", "row_number",
        "name", "beds", "cat", "phone", "email", "street", "municipality",
        "expire", "sec", "updated_at",
    ]
    with (args.out_dir / "rows.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=row_fields, lineterminator="\n")
        writer.writeheader()
        for row in sorted(
            all_rows,
            key=lambda r: (r.list_slug, r.region_raw, r.province_raw, r.row_number),
        ):
            writer.writerow({name: getattr(row, name) for name in row_fields})

    notes = (
        "Accredited-facility lists, one PDF per accreditation package, "
        "linked from the index page. Captured files are the 26 PDFs plus "
        "all.csv, derived by apps/web/scripts/philhealth/extract_lists.py. "
        "sourceUpdatedAt is the update date each PDF states. The lists record "
        "no facility identifiers or coordinates: ids are derived (PH + sha1 of "
        "normalized name+municipality+province), coordinates are null, and "
        "rows sharing that key become one facility with all its categories. "
        "Where one list repeats a key, rows merge only at the same street "
        "address (id suffix = sha1 of it); rows it repeats there with different "
        "facts stay separate. Core fields come from the highest-priority list "
        "recording them (facility-class lists first); SEC G/P means "
        "Government/Private. PhilHealth no longer links its Birthing Homes list "
        "(last seen as MCP_073126.pdf, a 404), so it is not included."
    )
    write_receipt(args.out_dir, captured, notes, missing, retrieved_at)
    print(f"wrote {args.out_dir / 'all.csv'}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
