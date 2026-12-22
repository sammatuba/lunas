import csv
import re
from pathlib import Path

import duckdb
import yaml

from data_foundation import (
    BuildError,
    ConfigError,
    DuplicateConflictError,
    MappingError,
)
from data_foundation.manifest import (
    SCHEMA_VERSION,
    build_manifest,
    sha256_file,
    utc_timestamp,
    write_json_canonical,
)
from data_foundation.receipts import resolve_source_csv

STANDARD_FIELDS = (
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
    "phone",
    "sourceUpdatedAt",
)
REQUIRED_FIELDS = ("facilityId", "name", "facilityType")
PRECISION_FIELD = "coordinatePrecision"
PRECISION_VALUES = ("exact", "approximate", "unknown")
PRECISION_STAGED = "__precision_raw"
TEXT_FIELDS = tuple(
    field for field in STANDARD_FIELDS if field not in ("latitude", "longitude")
)
LATITUDE_RANGE = (4.0, 22.0)
LONGITUDE_RANGE = (116.0, 127.0)
ARTIFACT_KEYS = (
    "parquet",
    "json",
    "geojson",
    "qualityReport",
    "manifest",
    "rejectedRows",
)

REASON_MISSING_REQUIRED = "missing-required-field"
REASON_COORD_RANGE = "coordinates-out-of-range"

STATUS_MAPPED = "mapped"
STATUS_UNMAPPED = "unmapped"
STATUS_REJECTED = "rejected"


def _quote_literal(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _load_yaml(path: Path, label: str, error_cls) -> dict:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise error_cls(f"{label} not found: {path}") from None
    except yaml.YAMLError as exc:
        raise error_cls(f"{label} is not valid YAML: {path}: {exc}") from exc
    if not isinstance(data, dict):
        raise error_cls(f"{label} must be a mapping: {path}")
    return data


def _resolve_extras(source_id: str, spec: dict) -> list:
    raw_extras = (spec or {}).get("extras")
    if raw_extras is None:
        return []
    if not isinstance(raw_extras, dict) or not raw_extras:
        raise MappingError(
            f"mapping for source '{source_id}' has an invalid 'extras' map"
        )
    extras = []
    targets = set()
    for header, declaration in raw_extras.items():
        if not isinstance(header, str) or not header:
            raise MappingError(
                f"mapping for source '{source_id}' has an invalid extras "
                f"source column {header!r}"
            )
        if isinstance(declaration, str):
            entry = {"column": header, "target": declaration, "type": "string"}
        elif isinstance(declaration, dict):
            unknown = set(declaration) - {"target", "type", "values"}
            if unknown:
                raise MappingError(
                    f"extras entry '{header}' for source '{source_id}' has "
                    f"unknown keys: {', '.join(sorted(unknown))}"
                )
            target = declaration.get("target")
            if not target or not isinstance(target, str):
                raise MappingError(
                    f"extras entry '{header}' for source '{source_id}' needs "
                    "a non-empty 'target' field name"
                )
            extra_type = declaration.get("type", "string")
            if extra_type not in ("string", "integer"):
                raise MappingError(
                    f"extras entry '{header}' for source '{source_id}' has "
                    f"unsupported type {extra_type!r} "
                    "(expected 'string' or 'integer')"
                )
            entry = {"column": header, "target": target, "type": extra_type}
            values = declaration.get("values")
            if values is not None:
                if target != PRECISION_FIELD:
                    raise MappingError(
                        f"extras entry '{header}' for source '{source_id}' "
                        "declares 'values'; only the "
                        f"'{PRECISION_FIELD}' target supports a value map"
                    )
                if extra_type != "string":
                    raise MappingError(
                        f"extras entry '{header}' for source '{source_id}' "
                        "declares 'values' with a non-string type"
                    )
                if not isinstance(values, dict) or not values:
                    raise MappingError(
                        f"extras entry '{header}' for source '{source_id}' "
                        "has an invalid 'values' map"
                    )
                canonical = {}
                for raw_key, mapped_value in values.items():
                    if (
                        not isinstance(raw_key, str)
                        or not isinstance(mapped_value, str)
                        or mapped_value not in PRECISION_VALUES
                    ):
                        raise MappingError(
                            f"extras entry '{header}' for source "
                            f"'{source_id}' has an invalid 'values' map; "
                            "targets must be one of: "
                            f"{', '.join(PRECISION_VALUES)}"
                        )
                    canonical[raw_key] = mapped_value
                entry["values"] = canonical
                entry["stagedAs"] = PRECISION_STAGED
        target = entry["target"]
        if target == PRECISION_FIELD and "values" not in entry:
            raise MappingError(
                f"mapping for source '{source_id}' maps extra '{header}' to "
                f"'{PRECISION_FIELD}' without a 'values' map"
            )
        if target.startswith("__") or target in STANDARD_FIELDS:
            raise MappingError(
                f"mapping for source '{source_id}' maps extra '{header}' to "
                f"reserved output field '{target}'"
            )
        if target in targets:
            raise MappingError(
                f"mapping for source '{source_id}' assigns extra target "
                f"'{target}' more than once"
            )
        targets.add(target)
        extras.append(entry)
    return extras


def _resolve_lost_letters(source_id: str, spec: dict) -> dict | None:
    """`lostLetters`: words whose letters the source's export replaced by marks."""
    declared = spec.get("lostLetters")
    if declared is None:
        return None
    valid = isinstance(declared, dict) and set(declared) == {"marks", "fields", "words"}
    if not valid or not all(declared.values()):
        raise MappingError(
            f"mapping for source '{source_id}' needs 'marks', 'fields' and 'words' "
            "in 'lostLetters'"
        )
    return declared


def restore_lost_letters(value: str, marks: str, words: list) -> str:
    """Put back the letters `marks` stand for, in reviewed words only.

    A marked word that fits no reviewed word, or several, raises ValueError.
    """

    def fits_word(found: str, word: str) -> bool:
        # The damaged exports kept ASCII, so a mark never stands for A-Z.
        return len(word) == len(found) and all(
            not w.isascii() if f in marks else f.upper() == w
            for f, w in zip(found, word, strict=True)
        )

    def restore(match: re.Match) -> str:
        found = match.group()
        fits = {word for word in words if fits_word(found, word)}
        if len(fits) != 1:
            raise ValueError(found)
        letters = zip(found, fits.pop(), strict=True)
        return "".join(
            (w if found.isupper() else w.lower()) if f in marks else f
            for f, w in letters
        )

    mark = f"[{re.escape(marks)}]"
    letter = rf"(?:[^\W\d_]|{mark})"
    return re.sub(rf"(?=\S*[^\W\d_]){letter}*{mark}{letter}*", restore, value)


def load_mapping(mapping_path: Path) -> dict:
    data = _load_yaml(Path(mapping_path), "mapping", MappingError)
    sources = data.get("sources")
    if not isinstance(sources, dict) or not sources:
        raise MappingError(f"mapping {mapping_path} needs a non-empty 'sources' map")
    resolved = {}
    for source_id, spec in sources.items():
        columns = (spec or {}).get("columns")
        if not isinstance(columns, dict) or not columns:
            raise MappingError(
                f"mapping for source '{source_id}' needs a non-empty 'columns' map"
            )
        by_field = {}
        for header, field in columns.items():
            if field not in STANDARD_FIELDS:
                raise MappingError(
                    f"mapping for source '{source_id}' maps '{header}' to "
                    f"unknown contract field '{field}'"
                )
            if field in by_field:
                raise MappingError(
                    f"mapping for source '{source_id}' assigns field "
                    f"'{field}' more than once"
                )
            by_field[field] = header
        missing = [field for field in REQUIRED_FIELDS if field not in by_field]
        if missing:
            raise MappingError(
                f"mapping for source '{source_id}' lacks required fields: "
                f"{', '.join(missing)}"
            )
        resolved[source_id] = {
            "columns": by_field,
            "extras": _resolve_extras(source_id, spec),
            "lostLetters": _resolve_lost_letters(source_id, spec),
        }
    return resolved


def merge_extras(mapping: dict) -> list:
    """Union per-source extras into one ordered column list.

    Order follows first declaration across sources; every staged view emits
    the full union so sources can be combined even when only some declare a
    given extra.
    """
    merged = []
    seen = {}
    for entry in mapping.values():
        for extra in entry["extras"]:
            target = extra["target"]
            prior = seen.get(target)
            if prior is not None:
                if prior["type"] != extra["type"]:
                    raise MappingError(
                        f"extra target '{target}' is declared with conflicting "
                        f"types {prior['type']!r} and {extra['type']!r}"
                    )
                if target == PRECISION_FIELD and prior["values"] != extra["values"]:
                    raise MappingError(
                        f"extra target '{target}' is declared with conflicting "
                        "'values' maps across sources"
                    )
                continue
            seen[target] = extra
            merged.append(extra)
    return merged


def load_config(config_path: Path) -> dict:
    config_path = Path(config_path)
    data = _load_yaml(config_path, "build config", ConfigError)
    version = data.get("schemaVersion", SCHEMA_VERSION)
    if version != SCHEMA_VERSION:
        raise ConfigError(f"unsupported schemaVersion {version!r} in {config_path}")
    mapping_name = data.get("mapping")
    if not mapping_name:
        raise ConfigError(f"config {config_path} requires 'mapping'")
    output_raw = data.get("outputDir")
    if not output_raw:
        raise ConfigError(f"config {config_path} requires 'outputDir'")
    output_dir = Path(output_raw)
    if not output_dir.is_absolute():
        output_dir = Path.cwd() / output_dir
    artifacts_raw = data.get("artifacts") or {}
    missing_keys = [key for key in ARTIFACT_KEYS if key not in artifacts_raw]
    if missing_keys:
        raise ConfigError(
            f"config {config_path} artifacts missing basenames: "
            f"{', '.join(missing_keys)}"
        )
    sources_raw = data.get("sources")
    if not isinstance(sources_raw, list) or not sources_raw:
        raise ConfigError(f"config {config_path} requires a non-empty 'sources' list")
    seen = set()
    sources = []
    for entry in sources_raw:
        source_id = (entry or {}).get("sourceId")
        receipt_path = (entry or {}).get("receiptPath")
        if not source_id or not receipt_path:
            raise ConfigError(
                f"config {config_path} source entries need sourceId and receiptPath"
            )
        if source_id in seen:
            raise ConfigError(f"config {config_path} repeats sourceId '{source_id}'")
        seen.add(source_id)
        csv_override = entry.get("csvPath")
        sources.append(
            {
                "sourceId": source_id,
                "receiptPath": (config_path.parent / receipt_path).resolve(),
                "csvPath": (config_path.parent / csv_override).resolve()
                if csv_override
                else None,
            }
        )
    crosswalk = data.get("crosswalk")
    if crosswalk is not None:
        if not isinstance(crosswalk, dict) or not crosswalk.get("path"):
            raise ConfigError(f"config {config_path} crosswalk requires 'path'")
        fill = crosswalk.get("fill")
        if not isinstance(fill, list) or not fill:
            raise ConfigError(f"config {config_path} crosswalk requires a 'fill' list")
        crosswalk = {
            "path": (config_path.parent / crosswalk["path"]).resolve(),
            "fill": fill,
        }
    return {
        "crosswalk": crosswalk,
        "baseDir": config_path.resolve().parent,
        "mappingPath": (config_path.parent / mapping_name).resolve(),
        "outputDir": output_dir.resolve(),
        "artifacts": {key: artifacts_raw[key] for key in ARTIFACT_KEYS},
        "sources": sources,
    }


def _stage_source(con, index: int, source: dict, entry: dict, extras: list) -> None:
    source_id = source["sourceId"]
    raw_table = f"raw_{index}"
    by_field = entry["columns"]
    declared = {extra["target"]: extra for extra in entry["extras"]}
    aliases = sorted(set(by_field.values()) | {e["column"] for e in entry["extras"]})
    projection = ", ".join(_quote_ident(alias) for alias in aliases)
    read_sql = (
        f"CREATE TABLE {raw_table} AS SELECT "
        f"row_number() OVER () AS __row, {projection} FROM read_csv("
        f"{_quote_literal(str(source['csvPath']))}, all_varchar = true, header = true)"
    )
    try:
        con.execute(read_sql)
    except duckdb.Error as exc:
        raise BuildError(
            f"source '{source_id}' could not read CSV with mapped columns: {exc}"
        ) from exc

    lost = entry["lostLetters"]
    for field in lost["fields"] if lost else []:
        column = _quote_ident(by_field[field])
        marked = con.execute(
            f"SELECT DISTINCT {column} FROM {raw_table} "
            f"WHERE regexp_matches({column}, ?)",
            [f"[{re.escape(lost['marks'])}]"],
        ).fetchall()
        for (value,) in marked:
            try:
                restored = restore_lost_letters(value, lost["marks"], lost["words"])
            except ValueError as exc:
                raise BuildError(
                    f"source '{source_id}' has an unreviewed damaged word {exc} "
                    f"in {field} {value!r}; add it to lostLetters"
                ) from exc
            con.execute(
                f"UPDATE {raw_table} SET {column} = ? WHERE {column} = ?",
                [restored, value],
            )

    def normalized(field: str) -> str:
        alias = by_field.get(field)
        if alias is None:
            return "CAST(NULL AS VARCHAR)"
        return f"nullif(trim({_quote_ident(alias)}), '')"

    def extra_columns(extra: dict) -> list:
        # Sources may map the same output target from differently named source
        # columns (e.g. two registries publishing "service capability" from
        # different headers). The merged extra list fixes the output column
        # order; when this source declares the target itself, its own
        # declaration wins so each CSV is staged from its real columns.
        own = declared.get(extra["target"])
        declared_extra = own if own is not None else extra
        staged_as = declared_extra.get("stagedAs", declared_extra["target"])
        target = _quote_ident(staged_as)
        flag = _quote_ident(f"__bad_{staged_as}")
        if own is None:
            if extra["type"] == "integer":
                return [f"CAST(NULL AS BIGINT) AS {target}", f"FALSE AS {flag}"]
            return [f"CAST(NULL AS VARCHAR) AS {target}"]
        raw_value = f"nullif(trim({_quote_ident(own['column'])}), '')"
        if own["type"] == "integer":
            coerced = f"try_cast({raw_value} AS BIGINT)"
            return [
                f"{coerced} AS {target}",
                # empty and unparsable values coerce to NULL and count as failures
                f"{coerced} IS NULL AS {flag}",
            ]
        return [f"{raw_value} AS {target}"]

    columns = [
        "__row",
        f"{_quote_literal(source_id)} AS __src",
    ]
    columns += [
        f"{normalized(field)} AS {_quote_ident(field)}" for field in TEXT_FIELDS
    ]
    columns += [
        f"{normalized('latitude')} AS latitude_raw",
        f"{normalized('longitude')} AS longitude_raw",
        f"try_cast({normalized('latitude')} AS DOUBLE) AS latitude_num",
        f"try_cast({normalized('longitude')} AS DOUBLE) AS longitude_num",
    ]
    columns += [expression for extra in extras for expression in extra_columns(extra)]
    con.execute(
        f"CREATE VIEW norm_{index} AS SELECT {', '.join(columns)} FROM {raw_table}"
    )


def _scalar(con, sql: str):
    return con.execute(sql).fetchone()[0]


def _collect_rejections(con) -> list:
    entries = []
    rows = con.execute(
        "SELECT __src, __row FROM staged WHERE "
        '"facilityId" IS NULL OR "name" IS NULL OR "facilityType" IS NULL '
        "ORDER BY __src, __row"
    ).fetchall()
    for source_id, row in rows:
        entries.append(
            {"sourceId": source_id, "row": row, "reason": REASON_MISSING_REQUIRED}
        )
    return entries


def _detect_conflicts(con) -> None:
    conflicting = con.execute(
        'SELECT "facilityId" FROM hashed '
        "GROUP BY 1 HAVING count(DISTINCT __payload) > 1 ORDER BY 1"
    ).fetchall()
    if not conflicting:
        return
    details = []
    for (facility_id,) in conflicting[:3]:
        occurrences = con.execute(
            'SELECT __src, __row FROM hashed WHERE "facilityId" = ? ORDER BY __row',
            [facility_id],
        ).fetchall()
        rendered = " vs ".join(f"{src} row {row}" for src, row in occurrences)
        details.append(f"facilityId '{facility_id}': {rendered}")
    suffix = (
        "" if len(conflicting) <= 3 else f" (+{len(conflicting) - 3} more facilityIds)"
    )
    raise DuplicateConflictError(
        "duplicate-conflict: shared facilityId has conflicting values — "
        + "; ".join(details)
        + suffix
    )


def _apply_crosswalk(con, crosswalk: dict) -> dict:
    """Merge reviewed record pairs that two sources publish under different ids.

    The primary record keeps its id and every value it records; only its blank
    `fill` fields take the secondary's value. The secondary's whole record stays
    on the merged one as `secondaryRecord`, with the filled fields named, so no
    disagreement is resolved out of sight. A pair the current records cannot
    satisfy fails the build: the crosswalk is stale and needs regenerating.
    """
    path = crosswalk["path"]
    if not path.is_file():
        raise ConfigError(f"crosswalk not found: {path}")
    columns = [row[0] for row in con.execute("DESCRIBE final").fetchall()]
    unknown = [f for f in crosswalk["fill"] if f not in columns or f.endswith("Id")]
    if unknown:
        raise ConfigError(f"crosswalk cannot fill: {', '.join(unknown)}")
    con.execute(
        'CREATE TABLE crosswalk AS SELECT "primaryId", "secondaryId" FROM read_csv('
        f"{_quote_literal(str(path))}, header = true, all_varchar = true)"
    )
    stale = [
        row[0]
        for row in con.execute(
            'SELECT id FROM (SELECT unnest(["primaryId", "secondaryId"]) AS id '
            'FROM crosswalk) LEFT JOIN final ON final."facilityId" = id '
            'GROUP BY id HAVING count(*) > 1 OR count(final."facilityId") = 0 '
            "ORDER BY id"
        ).fetchall()
    ]
    if stale:
        raise BuildError(
            f"crosswalk {path.name} is stale: {len(stale)} ids are missing from the "
            f"sources or paired twice (first: {', '.join(map(str, stale[:3]))})"
        )

    def blank(side: str, field: str) -> str:
        return f"coalesce(CAST({side}.{_quote_ident(field)} AS VARCHAR), '') = ''"

    def filled(field: str) -> str:
        return f"{blank('p', field)} AND NOT ({blank('s', field)})"

    replacements = ", ".join(
        f"CASE WHEN {filled(field)} THEN s.{_quote_ident(field)} "
        f"ELSE p.{_quote_ident(field)} END AS {_quote_ident(field)}"
        for field in crosswalk["fill"]
    )
    secondary = ", ".join(
        f"{_quote_ident(column)} := s.{_quote_ident(column)}" for column in columns
    )
    names = ", ".join(
        f"CASE WHEN {filled(field)} THEN {_quote_literal(field)} END"
        for field in crosswalk["fill"]
    )
    con.execute(
        f"CREATE TABLE merged AS SELECT p.* REPLACE ({replacements}), "
        'CASE WHEN s."facilityId" IS NOT NULL THEN struct_pack('
        f'{secondary}, "filledFields" := list_filter([{names}], x -> x IS NOT NULL)'
        ') END AS "secondaryRecord" FROM final p '
        'LEFT JOIN crosswalk c ON c."primaryId" = p."facilityId" '
        'LEFT JOIN final s ON s."facilityId" = c."secondaryId" '
        'WHERE p."facilityId" NOT IN (SELECT "secondaryId" FROM crosswalk) '
        'ORDER BY p."facilityId"'
    )
    outcomes = {
        field: con.execute(
            "SELECT count(*) FILTER (WHERE list_contains("
            f'"secondaryRecord"."filledFields", {_quote_literal(field)})), '
            f"count(*) FILTER (WHERE NOT ({blank('merged', field)}) AND "
            f"coalesce(CAST(\"secondaryRecord\".{_quote_ident(field)} AS VARCHAR), '')"
            f" NOT IN ('', CAST({_quote_ident(field)} AS VARCHAR))) FROM merged"
        ).fetchone()
        for field in crosswalk["fill"]
    }
    con.execute("DROP TABLE final")
    con.execute("ALTER TABLE merged RENAME TO final")
    return {
        "path": path.name,
        "sha256": sha256_file(path),
        "pairs": _scalar(con, "SELECT count(*) FROM crosswalk"),
        "filled": {field: counts[0] for field, counts in outcomes.items()},
        "differing": {field: counts[1] for field, counts in outcomes.items()},
    }


def build_config(config_path) -> dict:
    config = load_config(config_path)
    mapping = load_mapping(config["mappingPath"])
    extras = merge_extras(mapping)
    output_dir = config["outputDir"]
    artifacts = config["artifacts"]

    sources = []
    receipts_by_id = {}
    for source in config["sources"]:
        receipt, csv_path = resolve_source_csv(source["receiptPath"], source["csvPath"])
        source_id = source["sourceId"]
        if receipt["sourceId"] != source_id:
            raise BuildError(
                f"receipt {source['receiptPath']} declares sourceId "
                f"'{receipt['sourceId']}' but config lists '{source_id}'"
            )
        if source_id not in mapping:
            raise MappingError(f"mapping has no entry for source '{source_id}'")
        receipts_by_id[source_id] = receipt
        sources.append({**source, "csvPath": csv_path})

    con = duckdb.connect()
    try:
        con.execute("SET threads TO 1")
        con.execute("SET preserve_insertion_order TO true")
        for index, source in enumerate(sources):
            _stage_source(con, index, source, mapping[source["sourceId"]], extras)
        union_sql = " UNION ALL ".join(
            f"SELECT * FROM norm_{index}" for index in range(len(sources))
        )
        con.execute(f"CREATE TABLE staged AS {union_sql}")

        input_count = _scalar(con, "SELECT count(*) FROM staged")
        rejected_entries = _collect_rejections(con)
        rows_per_source = {
            source_id: count
            for source_id, count in con.execute(
                "SELECT __src, count(*) FROM staged GROUP BY __src ORDER BY __src"
            ).fetchall()
        }

        required_predicate = " AND ".join(
            f"{_quote_ident(field)} IS NOT NULL" for field in REQUIRED_FIELDS
        )
        con.execute(
            f"CREATE TABLE valid AS SELECT * FROM staged WHERE {required_predicate}"
        )
        payload_parts = [_quote_ident(field) for field in TEXT_FIELDS]
        payload_parts += ["latitude_raw", "longitude_raw"]
        payload_expr = "concat_ws(chr(31), " + ", ".join(payload_parts) + ")"
        con.execute(
            "CREATE TABLE hashed AS SELECT *, md5("
            + payload_expr
            + ") AS __payload FROM valid"
        )
        _detect_conflicts(con)
        con.execute(
            "CREATE TABLE ranked AS SELECT *, row_number() OVER "
            '(PARTITION BY "facilityId", __payload ORDER BY __row) AS __dup FROM hashed'
        )
        equivalent_duplicates = _scalar(
            con,
            "SELECT coalesce(sum(cnt - 1), 0) FROM (SELECT count(*) AS cnt FROM ranked "
            'GROUP BY "facilityId", __payload HAVING count(*) > 1)',
        )

        lat_lo, lat_hi = LATITUDE_RANGE
        lon_lo, lon_hi = LONGITUDE_RANGE
        status_expr = (
            "CASE WHEN latitude_num IS NULL OR longitude_num IS NULL THEN "
            f"'{STATUS_UNMAPPED}' "
            f"WHEN latitude_num BETWEEN {lat_lo!r} AND {lat_hi!r} "
            f"AND longitude_num BETWEEN {lon_lo!r} AND {lon_hi!r} "
            f"THEN '{STATUS_MAPPED}' ELSE '{STATUS_REJECTED}' END"
        )
        con.execute(
            f"CREATE TABLE classified AS SELECT *, {status_expr} AS __status "
            "FROM ranked WHERE __dup = 1"
        )

        coordinate_rejected = con.execute(
            'SELECT __src, __row, "facilityId", latitude_raw, longitude_raw '
            f"FROM classified WHERE __status = '{STATUS_REJECTED}' "
            "ORDER BY __src, __row"
        ).fetchall()
        for source_id, row, facility_id, lat_raw, lon_raw in coordinate_rejected:
            rejected_entries.append(
                {
                    "sourceId": source_id,
                    "row": row,
                    "reason": REASON_COORD_RANGE,
                    "facilityId": facility_id,
                    "latitude": lat_raw,
                    "longitude": lon_raw,
                }
            )

        precision_extra = next(
            (extra for extra in extras if extra["target"] == PRECISION_FIELD), None
        )
        if precision_extra is not None:
            whens = "".join(
                f" WHEN {_quote_literal(raw)} THEN {_quote_literal(canon)}"
                for raw, canon in sorted(precision_extra["values"].items())
            )
            precision_expr = (
                f"CASE WHEN __status = '{STATUS_UNMAPPED}' THEN CAST(NULL AS VARCHAR) "
                f"ELSE CASE trim(coalesce("
                f"{_quote_ident(precision_extra['stagedAs'])}, ''))"
                f"{whens} ELSE {_quote_literal('unknown')} END END"
            )
        else:
            precision_expr = (
                f"CASE WHEN __status = '{STATUS_UNMAPPED}' THEN CAST(NULL AS VARCHAR) "
                "WHEN strpos(latitude_raw, '.') > 0 AND strpos(longitude_raw, '.') > 0 "
                "THEN 'exact' ELSE 'unknown' END"
            )

        text_columns = ", ".join(_quote_ident(field) for field in TEXT_FIELDS)
        extra_columns = "".join(
            f", {_quote_ident(extra['target'])}"
            for extra in extras
            if extra["target"] != PRECISION_FIELD
        )
        con.execute(
            f"CREATE TABLE final AS SELECT {text_columns}, "
            'latitude_num AS "latitude", longitude_num AS "longitude", '
            f'{precision_expr} AS "coordinatePrecision", __src AS "sourceId"'
            f"{extra_columns} "
            f"FROM classified WHERE __status <> '{STATUS_REJECTED}' "
            'ORDER BY "facilityId"'
        )

        coerced_failures = {
            extra["target"]: int(
                _scalar(
                    con,
                    "SELECT count(*) FROM classified WHERE __status <> '"
                    f"{STATUS_REJECTED}' AND "
                    f"{_quote_ident('__bad_' + extra['target'])}",
                )
            )
            for extra in extras
            if extra["type"] == "integer"
        }

        unmapped_count = _scalar(
            con, f"SELECT count(*) FROM classified WHERE __status = '{STATUS_UNMAPPED}'"
        )

        crosswalk_report = None
        if config["crosswalk"] is not None:
            crosswalk_report = _apply_crosswalk(con, config["crosswalk"])
            unmapped_count = _scalar(
                con,
                "SELECT count(*) FROM final "
                "WHERE latitude IS NULL OR longitude IS NULL",
            )

        output_dir.mkdir(parents=True, exist_ok=True)
        parquet_path = output_dir / artifacts["parquet"]
        con.execute(
            f"COPY final TO {_quote_literal(str(parquet_path))} (FORMAT PARQUET)"
        )

        cursor = con.execute("SELECT * FROM final")
        names = [description[0] for description in cursor.description]
        records = [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]
    finally:
        con.close()

    published_count = len(records)
    unmapped_count = int(unmapped_count)
    rejected_count = len(rejected_entries)
    counts = {
        "input": int(input_count),
        "published": published_count,
        "unmapped": unmapped_count,
        "rejected": rejected_count,
        "equivalentDuplicates": int(equivalent_duplicates),
    }
    if crosswalk_report is not None:
        counts["merged"] = crosswalk_report["pairs"]

    for record in records:
        for entry in (record, record.get("secondaryRecord")):
            if entry is not None:
                entry["sourceUrl"] = receipts_by_id[entry["sourceId"]]["sourceUrl"]

    json_path = output_dir / artifacts["json"]
    write_json_canonical(json_path, records)

    features = []
    for record in records:
        if record["latitude"] is None or record["longitude"] is None:
            continue
        properties = {
            key: value
            for key, value in record.items()
            if key not in ("latitude", "longitude")
        }
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [record["longitude"], record["latitude"]],
                },
                "properties": properties,
            }
        )
    geojson_path = output_dir / artifacts["geojson"]
    write_json_canonical(
        geojson_path, {"type": "FeatureCollection", "features": features}
    )

    rejected_entries.sort(key=lambda entry: (entry["sourceId"], entry["row"]))
    rejected_fields = (
        "sourceId",
        "row",
        "reason",
        "facilityId",
        "name",
        "facilityType",
        "latitude",
        "longitude",
    )
    rejected_path = output_dir / artifacts["rejectedRows"]
    with open(rejected_path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(rejected_fields)
        for entry in rejected_entries:
            writer.writerow([entry.get(field, "") for field in rejected_fields])

    timestamp = utc_timestamp()
    quality_report = {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": timestamp,
        "rowCounts": counts,
        "sources": [
            {
                "sourceId": source["sourceId"],
                "sourceUrl": receipts_by_id[source["sourceId"]]["sourceUrl"],
                "rows": rows_per_source.get(source["sourceId"], 0),
            }
            for source in sources
        ],
        "diagnostics": {
            "path": artifacts["rejectedRows"],
            "sha256": sha256_file(rejected_path),
            "bytes": rejected_path.stat().st_size,
        },
        "rejections": [
            {
                "sourceId": entry["sourceId"],
                "row": entry["row"],
                "reason": entry["reason"],
                **(
                    {"facilityId": entry["facilityId"]}
                    if entry.get("facilityId")
                    else {}
                ),
            }
            for entry in rejected_entries
        ],
        "unmappedRows": [
            record["facilityId"] for record in records if record["latitude"] is None
        ],
    }
    if extras:
        quality_report["coercedIntegerFailures"] = coerced_failures
    if crosswalk_report is not None:
        quality_report["crosswalk"] = crosswalk_report
    quality_path = output_dir / artifacts["qualityReport"]
    write_json_canonical(quality_path, quality_report)

    artifact_names = (
        artifacts["parquet"],
        artifacts["json"],
        artifacts["geojson"],
        artifacts["qualityReport"],
    )
    artifact_entries = [
        {
            "path": name,
            "sha256": sha256_file(output_dir / name),
            "bytes": (output_dir / name).stat().st_size,
        }
        for name in sorted(artifact_names)
    ]

    manifest = build_manifest(
        built_at=timestamp,
        duckdb_version=duckdb.__version__,
        source_receipts={
            source_id: {
                "sourceUrl": receipt["sourceUrl"],
                "sha256": receipt["sha256"],
                "retrievedAt": receipt["retrievedAt"],
                # Provenance surface: consumers (e.g. public provenance pages)
                # render the license and capture notes verbatim from the
                # manifest instead of needing the raw receipt files.
                "license": receipt.get("license"),
                "notes": receipt.get("notes"),
            }
            for source_id, receipt in receipts_by_id.items()
        },
        row_counts=counts,
        artifacts=artifact_entries,
    )
    manifest_path = output_dir / artifacts["manifest"]
    write_json_canonical(manifest_path, manifest)

    return {
        "outputDir": str(output_dir),
        "manifestPath": str(manifest_path),
        "rowCounts": counts,
        "artifacts": [entry["path"] for entry in artifact_entries],
    }
