# Architecture boundaries

## Dependency direction

```text
apps/web  -> @lunas/contracts, @lunas/maps
apps/mcp  -> (zero runtime deps; SQL over D1 derived from committed artifacts)
apps/og   -> @resvg/resvg-wasm (SQL over D1 derived from committed artifacts)
apps/web/data -> packages/data-foundation
```

No arrow points from `packages/*` to `apps/*`.

## Package responsibilities

- **`@lunas/contracts`**: Serializable Zod schemas (`FacilitySchema`, `HospitalFacilitySchema`) safe in browsers, Workers, and Node. Zero framework or Node-only imports.
- **`@lunas/maps`**: PMTiles protocol setup, Protomaps basemap style generation, MapLibre React client, haversine geo helpers, and Google Maps / Sakay navigation hand-offs.
- **`packages/data-foundation`**: Receipt/hash verification, DuckDB transformation, deterministic serialization, quality reports, and artifact manifests.

## Worker isolation

`lunas-web`, `lunas-mcp`, and `lunas-og` are deployed as separate Cloudflare Workers mapped onto distinct route prefixes of `lunas.sammatuba.com`:
- `lunas.sammatuba.com/*` → `lunas-web`
- `lunas.sammatuba.com/mcp*` and `lunas.sammatuba.com/.well-known/mcp/*` → `lunas-mcp`
- `lunas.sammatuba.com/og/*` → `lunas-og`

A bug or traffic spike on the MCP or OG worker cannot impact the static web directory.

## Data provenance boundary

Registry facts in web pages, directory responses, JSON-LD, `/llms.txt`, OG cards and MCP tools come from the official captures verified by `packages/data-foundation`. Unrecorded claims (hours, current accreditation guarantees, inferred coordinates) are forbidden. Each source link on a facility page uses the date of its own capture.

The public `data/` directory holds only aggregate counts in `summary.json`. The web Worker reads a bundled index for bounded search requests. The full registry, index and Parquet files stay out of static assets. Facility pages and their sitemap remain public. The browser ranks nearby results locally and hands off only the destination when someone asks for directions.

Area requests return map points with numeric slots. The browser sends the slots for one page in numeric order, without distances or a user's coordinates. The Worker allows up to 24 named nearby cards per page and budgets five such pages per minute per network address at each Cloudflare location. Shared connections can reach that limit together. Public facility pages can still be collected individually.
