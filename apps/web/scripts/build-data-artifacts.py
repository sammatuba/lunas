#!/usr/bin/env python3
"""Build the client-side query artifacts from the committed registry.

The site is a static PWA that searches the registry inside the browser. This
script derives what it needs from the receipted registry
(deployed-artifacts/facilities.json — the same file the data lane verifies):

  facilities-index.json
                      every facility, column by column, with the fields the
                      browser searches and shows
  facilities.parquet  one row per facility, all published fields plus a
                      precomputed lowercase searchText column; the public
                      dataset download
  summary.json        totals, per-group/per-category counts, per-region counts
                      (powers the landing stats and category browser without
                      loading the index)
  featured.json       the featured-facility pool: well-documented facilities
                      (coordinates, phone, capability, accreditation) with a
                      geographic spread cap, deterministically scored; the
                      landing rotates through it by day
  artifacts-receipt.json  SHA-256 of every input and output, tying the
                      derived artifacts to the registry manifest digest

Deterministic: same input registry → byte-identical outputs (no timestamps
except those copied from the registry manifest). All transforms are plain
DuckDB SQL over read_json — no pandas/pyarrow dependency.

Usage:
  uv run --project packages/data-foundation \
    python apps/web/scripts/build-data-artifacts.py
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

import duckdb

APP_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = APP_DIR / "deployed-artifacts"

# Mirrors src/utilities/categories.ts. Category resolution in SQL must match
# categorySlugsOf exactly: recorded categories ('|'-separated) win; NHFR rows
# fall back by their recorded facilityType.
FACILITY_TYPE_FALLBACK_SQL = """
    CASE lower(trim(facilityType))
        WHEN 'hospital' THEN 'hospital'
        WHEN 'animal bite treatment center' THEN 'animal-bite'
        ELSE ''
    END
"""
CATEGORIES_RESOLVED_SQL = f"""
    CASE
        WHEN categories IS NOT NULL AND length(categories) > 0 THEN categories
        ELSE {FACILITY_TYPE_FALLBACK_SQL}
    END
"""

FEATURED_POOL_SIZE = 120
FEATURED_MAX_PER_REGION = 12

# What the browser searches and shows (src/utilities/facilitiesQuery.ts).
INDEX_COLUMNS = {
    "facilityId": "facilityId",
    "name": "name",
    "facilityType": "facilityType",
    "ownership": "ownership",
    "region": "region",
    "province": "province",
    "cityMunicipality": "cityMunicipality",
    "barangay": "barangay",
    "address": "address",
    "latitude": "latitude",
    "longitude": "longitude",
    "phone": "phone",
    "serviceCapability": "serviceCapability",
    "bedCapacity": "bedCapacity",
    "categoriesResolved": CATEGORIES_RESOLVED_SQL,
    "secondaryCityMunicipality": "secondaryRecord.cityMunicipality",
    "secondaryProvince": "secondaryRecord.province",
    "secondaryAddress": "secondaryRecord.address",
    "secondaryPhone": "secondaryRecord.phone",
}
# Few distinct values: stored once each, with one position per row (-1 = none).
INDEX_DICTIONARY_COLUMNS = {
    "facilityType",
    "ownership",
    "region",
    "province",
    "cityMunicipality",
    "serviceCapability",
    "categoriesResolved",
    "secondaryProvince",
}

PARQUET_COLUMNS = [
    "facilityId",
    "name",
    "facilityType",
    "ownership",
    "region",
    "province",
    "cityMunicipality",
    "barangay",
    "address",
    "latitude",
    "longitude",
    "coordinatePrecision",
    "phone",
    "email",
    "website",
    "serviceCapability",
    "bedCapacity",
    "categories",
    "categoriesResolved",
    "accreditationExpiries",
    "sourceUrl",
    "sourceUpdatedAt",
    "secondaryFacilityId",
    "secondaryProvince",
    "searchText",
]

REGISTRY_JSON_COLUMNS = {
    "facilityId": "VARCHAR",
    "name": "VARCHAR",
    "facilityType": "VARCHAR",
    "ownership": "VARCHAR",
    "region": "VARCHAR",
    "province": "VARCHAR",
    "cityMunicipality": "VARCHAR",
    "barangay": "VARCHAR",
    "address": "VARCHAR",
    "latitude": "DOUBLE",
    "longitude": "DOUBLE",
    "coordinatePrecision": "VARCHAR",
    "phone": "VARCHAR",
    "email": "VARCHAR",
    "website": "VARCHAR",
    "serviceCapability": "VARCHAR",
    "bedCapacity": "BIGINT",
    "categories": "VARCHAR",
    "accreditationExpiries": "VARCHAR",
    "sourceUrl": "VARCHAR",
    "sourceUpdatedAt": "VARCHAR",
    "secondaryRecord": (
        "STRUCT(facilityId VARCHAR, cityMunicipality VARCHAR, "
        "province VARCHAR, address VARCHAR, phone VARCHAR)"
    ),
}

CATEGORY_LABELS = {
    "hospital": "Hospital",
    "animal-bite": "Animal bite",
    "ambulance": "Ambulance",
    "yakap": "YAKAP primary care",
    "gamot": "GAMOT medicine",
    "dental": "Dental",
    "optometry": "Optometry",
    "maternity": "Maternity",
    "postpartum": "Postpartum ultrasound",
    "antenatal": "Antenatal ultrasound",
    "transvaginal-ultrasound": "Transvaginal ultrasound",
    "pelvic-ultrasound": "Pelvic ultrasound",
    "family-planning": "Family planning",
    "malnutrition": "Malnutrition care",
    "dialysis": "Dialysis",
    "cancer-treatment": "Cancer treatment",
    "hiv-treatment": "HIV treatment",
    "drug-rehab": "Drug rehabilitation",
    "tb-dots": "TB-DOTS",
    "malaria": "Malaria",
    "covid-testing": "COVID-19 testing",
    "community-isolation": "Community isolation",
    "covid-home-care": "COVID-19 home care",
    "clinical-laboratory": "Clinical laboratory",
    "cancer-screening": "Cancer screening",
    "ambulatory-surgery": "Ambulatory surgery",
}
CATEGORY_GROUP_OF = {
    "hospital": "hospitals",
    "animal-bite": "emergency",
    "ambulance": "emergency",
    "yakap": "everyday",
    "gamot": "everyday",
    "dental": "everyday",
    "optometry": "everyday",
    "maternity": "mother-child",
    "postpartum": "mother-child",
    "antenatal": "mother-child",
    "transvaginal-ultrasound": "mother-child",
    "pelvic-ultrasound": "mother-child",
    "family-planning": "mother-child",
    "malnutrition": "mother-child",
    "dialysis": "chronic",
    "cancer-treatment": "chronic",
    "hiv-treatment": "chronic",
    "drug-rehab": "chronic",
    "tb-dots": "infectious",
    "malaria": "infectious",
    "covid-testing": "infectious",
    "community-isolation": "infectious",
    "covid-home-care": "infectious",
    "clinical-laboratory": "diagnostics",
    "cancer-screening": "diagnostics",
    "ambulatory-surgery": "diagnostics",
}
GROUP_ORDER = [
    "hospitals",
    "emergency",
    "everyday",
    "mother-child",
    "chronic",
    "infectious",
    "diagnostics",
]
GROUP_LABELS = {
    "hospitals": "Hospitals",
    "emergency": "Animal bite & emergency",
    "everyday": "Everyday care",
    "mother-child": "Mother & child",
    "chronic": "Dialysis & chronic care",
    "infectious": "Infectious disease",
    "diagnostics": "Lab, tests & procedures",
}
CATEGORY_SLUGS_IN_ORDER = list(CATEGORY_LABELS.keys())

KNOWN_CATEGORIES_SQL = "(" + ", ".join(f"'{slug}'" for slug in CATEGORY_LABELS) + ")"


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> int:
    registry_path = ARTIFACTS_DIR / "facilities.json"
    manifest_path = ARTIFACTS_DIR / "manifest.json"
    if not registry_path.exists() or not manifest_path.exists():
        print(f"missing registry artifacts under {ARTIFACTS_DIR}", file=sys.stderr)
        return 1

    manifest = json.loads(manifest_path.read_text())
    built_at = manifest.get("builtAt") or ""

    con = duckdb.connect()
    con.execute("SET TimeZone='UTC'")
    registry_sql = f"""
        read_json('{registry_path}', format='array', columns={json.dumps(REGISTRY_JSON_COLUMNS)})
    """

    # ---- facilities.parquet ------------------------------------------------
    search_text_sql = f"""
        lower(concat_ws(' ',
            name, cityMunicipality, province, region, address, barangay,
            {CATEGORIES_RESOLVED_SQL},
            secondaryRecord.cityMunicipality, secondaryRecord.province,
            secondaryRecord.address
        ))
    """
    select_columns = []
    for column in PARQUET_COLUMNS:
        if column == "searchText":
            select_columns.append(f"{search_text_sql} AS searchText")
        elif column == "categoriesResolved":
            select_columns.append(f"{CATEGORIES_RESOLVED_SQL} AS categoriesResolved")
        elif column == "secondaryFacilityId":
            select_columns.append("secondaryRecord.facilityId AS secondaryFacilityId")
        elif column == "secondaryProvince":
            select_columns.append("secondaryRecord.province AS secondaryProvince")
        else:
            select_columns.append(column)

    parquet_path = ARTIFACTS_DIR / "facilities.parquet"
    parquet_tmp = ARTIFACTS_DIR / "facilities.parquet.tmp"
    con.execute(
        f"""
        COPY (
            SELECT {", ".join(select_columns)}
            FROM {registry_sql}
        )
        TO '{parquet_tmp}' (FORMAT PARQUET, COMPRESSION ZSTD)
        """
    )
    # Promotion to the final names happens once every artifact is complete
    # (see the end of main): a mid-run crash must never leave a new artifact
    # paired with a stale sibling or receipt.

    # ---- facilities-index.json ---------------------------------------------
    # Rows are stored in the default result order, so the browser never sorts
    # names itself.
    index_rows = con.execute(
        f"""
        SELECT {", ".join(INDEX_COLUMNS.values())}
        FROM {registry_sql} ORDER BY name, facilityId
        """
    ).fetchall()
    index_columns = {}
    for name, values in zip(INDEX_COLUMNS, zip(*index_rows)):
        if name in INDEX_DICTIONARY_COLUMNS:
            distinct = sorted({value for value in values if value is not None})
            position = {value: at for at, value in enumerate(distinct)}
            index_columns[name] = {
                "values": distinct,
                "rows": [position.get(value, -1) for value in values],
            }
        else:
            index_columns[name] = values
    index_tmp = ARTIFACTS_DIR / "facilities-index.json.tmp"
    index_tmp.write_text(
        json.dumps(
            {"count": len(index_rows), "columns": index_columns},
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n"
    )

    # ---- summary.json ------------------------------------------------------
    totals = con.execute(
        f"""
        SELECT count(*), count_if(latitude IS NOT NULL AND longitude IS NOT NULL),
               count(DISTINCT CASE WHEN length(region) > 0 THEN region END)
        FROM {registry_sql}
        """
    ).fetchone()
    assert totals is not None
    facility_count, with_coordinates, region_count = totals

    category_counts: dict[str, int] = {}
    for slug, count in con.execute(
        f"""
        SELECT slug, count(*) AS n
        FROM (
            SELECT unnest(string_split({CATEGORIES_RESOLVED_SQL}, '|')) AS slug
            FROM {registry_sql}
        )
        WHERE slug IN {KNOWN_CATEGORIES_SQL}
        GROUP BY slug
        """
    ).fetchall():
        category_counts[slug] = count

    region_counts = con.execute(
        f"""
        SELECT region, count(*) AS n FROM {registry_sql}
        WHERE length(region) > 0
        GROUP BY region ORDER BY region
        """
    ).fetchall()

    # Group counts are DISTINCT facilities matching any of the group's
    # categories — the chip count must equal what selecting the group shows.
    # (Summing category occurrences would double-count multi-category rows:
    # one facility accredited for yakap AND gamot is one everyday facility.)
    groups = []
    for group in GROUP_ORDER:
        categories = [
            {
                "slug": slug,
                "label": CATEGORY_LABELS[slug],
                "count": category_counts.get(slug, 0),
            }
            for slug in CATEGORY_SLUGS_IN_ORDER
            if CATEGORY_GROUP_OF[slug] == group
        ]
        group_slugs = [category["slug"] for category in categories]
        (group_count,) = con.execute(
            f"""
            SELECT count(DISTINCT facilityId)
            FROM (
                SELECT facilityId, unnest(string_split({CATEGORIES_RESOLVED_SQL}, '|')) AS slug
                FROM {registry_sql}
            )
            WHERE slug IN ({", ".join(f"'{slug}'" for slug in group_slugs)})
            """
        ).fetchone()
        groups.append(
            {
                "slug": group,
                "label": GROUP_LABELS[group],
                "count": group_count,
                "categories": categories,
            }
        )

    summary = {
        "builtAt": built_at,
        # Pages request the index by this version, so no cache can pair a new
        # page with the previous release's data.
        "indexVersion": sha256_of(index_tmp)[:12],
        "totals": {
            "facilities": facility_count,
            "withCoordinates": with_coordinates,
            "categories": len(CATEGORY_SLUGS_IN_ORDER),
            "regions": region_count,
        },
        "groups": groups,
        "regions": [{"region": region, "count": count} for region, count in region_counts],
    }
    summary_path = ARTIFACTS_DIR / "summary.json"
    summary_tmp = ARTIFACTS_DIR / "summary.json.tmp"
    summary_tmp.write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n")

    # ---- featured.json ------------------------------------------------------
    # Deterministic "good information" score over registry-recorded facts only,
    # restricted to facilities with coordinates (the featured cards show a map
    # focus and the near-me distance math). Per-region cap keeps the pool
    # spanning the country instead of collapsing into metro clusters.
    featured_query = f"""
        WITH scored AS (
            SELECT
                facilityId, name, facilityType,
                {CATEGORIES_RESOLVED_SQL} AS categoriesResolved,
                cityMunicipality, province, region, ownership,
                serviceCapability, bedCapacity, phone, latitude, longitude,
                (CASE WHEN phone IS NOT NULL AND length(phone) > 0 THEN 2 ELSE 0 END
                 + CASE WHEN serviceCapability IS NOT NULL THEN 1 ELSE 0 END
                 + CASE WHEN bedCapacity IS NOT NULL AND bedCapacity > 0 THEN 1 ELSE 0 END
                 + CASE WHEN accreditationExpiries IS NOT NULL
                        AND length(accreditationExpiries) > 0 THEN 1 ELSE 0 END
                 + CASE WHEN (email IS NOT NULL AND length(email) > 0)
                          OR (website IS NOT NULL AND length(website) > 0)
                        THEN 1 ELSE 0 END
                 + CASE WHEN ownership IS NOT NULL AND length(ownership) > 0
                        THEN 1 ELSE 0 END
                 + CASE WHEN (address IS NOT NULL AND length(address) > 0)
                          OR (barangay IS NOT NULL AND length(barangay) > 0)
                        THEN 1 ELSE 0 END
                ) AS score
            FROM {registry_sql}
            WHERE latitude IS NOT NULL
              AND longitude IS NOT NULL
              AND length(trim(name)) >= 6
        )
        SELECT * FROM (
            SELECT *,
                row_number() OVER (
                    PARTITION BY CASE WHEN length(region) > 0 THEN region ELSE '—' END
                    ORDER BY score DESC, name ASC, facilityId ASC
                ) AS region_rank
            FROM scored
        )
        WHERE region_rank <= {FEATURED_MAX_PER_REGION}
        ORDER BY score DESC, name ASC, facilityId ASC
        LIMIT {FEATURED_POOL_SIZE}
    """
    columns = [description[0] for description in con.description] if con.description else []
    featured_rows_raw = con.execute(featured_query).fetchall()
    columns = [description[0] for description in con.description]

    def row_to_dict(values: tuple) -> dict:
        record = dict(zip(columns, values))
        return {
            "facilityId": record["facilityId"],
            "name": record["name"],
            "facilityType": record["facilityType"] or "",
            "categories": record["categoriesResolved"] or None,
            "cityMunicipality": record["cityMunicipality"] or "",
            "province": record["province"] or "",
            "region": record["region"] or "",
            "ownership": record["ownership"] or "",
            "serviceCapability": record["serviceCapability"],
            "bedCapacity": record["bedCapacity"],
            "phone": record["phone"] or "",
            "latitude": record["latitude"],
            "longitude": record["longitude"],
            "score": record["score"],
        }

    featured_rows = [row_to_dict(values) for values in featured_rows_raw]

    featured = {
        "builtAt": built_at,
        "note": (
            "Deterministically scored pool of well-documented registry facilities "
            "(coordinates + phone/capability/accreditation) with a per-region cap. "
            "The landing page rotates a daily selection from this pool; photos, "
            "when a Google Places key is configured, come from Google's API at "
            "run time and are never stored here."
        ),
        "facilities": featured_rows,
    }
    featured_path = ARTIFACTS_DIR / "featured.json"
    featured_tmp = ARTIFACTS_DIR / "featured.json.tmp"
    featured_tmp.write_text(json.dumps(featured, ensure_ascii=False, indent=1) + "\n")

    # ---- artifacts-receipt.json ---------------------------------------------
    outputs = {
        "facilities.parquet": parquet_tmp,
        "facilities-index.json": index_tmp,
        "summary.json": summary_tmp,
        "featured.json": featured_tmp,
    }
    receipt = {
        "note": (
            "Derived client artifacts for the static PWA (intent Amendment 4). "
            "Inputs are the receipted registry artifacts; the data lane "
            "(data/build.yml + verify) remains the provenance authority. "
            "Regenerate with scripts/build-data-artifacts.py after every data "
            "lane rebuild."
        ),
        "generator": "apps/web/scripts/build-data-artifacts.py",
        "inputs": {
            "facilities.json": {
                "sha256": sha256_of(registry_path),
                "bytes": registry_path.stat().st_size,
            },
            "manifest.json": {
                "sha256": sha256_of(manifest_path),
                "builtAt": built_at,
            },
        },
        "outputs": {
            name: {"sha256": sha256_of(path), "bytes": path.stat().st_size}
            for name, path in outputs.items()
        },
        "policy": {
            "featuredPoolSize": FEATURED_POOL_SIZE,
            "featuredMaxPerRegion": FEATURED_MAX_PER_REGION,
            "parquetCompression": "zstd",
            "categoryLogic": "mirrors src/utilities/categories.ts",
        },
    }
    receipt_tmp = ARTIFACTS_DIR / "artifacts-receipt.json.tmp"
    receipt_tmp.write_text(json.dumps(receipt, ensure_ascii=False, indent=1) + "\n")

    # All artifacts are complete on disk — promote them together so a
    # reader never sees a new artifact beside a stale sibling or receipt.
    for tmp in (parquet_tmp, index_tmp, summary_tmp, featured_tmp, receipt_tmp):
        tmp.replace(ARTIFACTS_DIR / tmp.name.removesuffix(".tmp"))

    parquet_bytes = parquet_path.stat().st_size
    featured_regions = len({row["region"] or "—" for row in featured_rows})
    print(
        f"artifacts: {facility_count} facilities → parquet {parquet_bytes / 1048576:.1f} MB, "
        f"summary ({facility_count} rows, {region_count} regions), "
        f"featured pool {len(featured_rows)} across {featured_regions} regions"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
