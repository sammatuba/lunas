# Technology stack

- **Runtime & tooling**: Node 24, pnpm 11, Python 3.13, uv, mise, Biome (formatting + import sorting), Oxlint (`--type-aware --deny-warnings`), TypeScript 5.9, Ruff + Pytest.
- **Web directory (`apps/web`)**: Next.js 16 static export (`output: 'export'`), React 19, Tailwind CSS v4, Radix UI primitives, DuckDB-WASM (EH bundle, split wasm parts) + Apache Arrow for local browser SQL over zstd Parquet, MapLibre GL + Protomaps PMTiles basemap, offline-capable Service Worker.
- **Edge infrastructure (Cloudflare)**:
  - `lunas-web`: Cloudflare Workers Static Assets + R2 `206` byte-range proxy for `/basemap/*` on `lunas.sammatuba.com/*`.
  - `lunas-mcp`: Isolated Cloudflare Worker + D1 implementing MCP Streamable HTTP (`2025-06-18` / `2025-03-26` / `2024-11-05`) on `lunas.sammatuba.com/mcp`.
  - `lunas-og`: Isolated Cloudflare Worker + D1 + `resvg-wasm` generating 1200×630 PNG preview cards on `lunas.sammatuba.com/og/*`.
- **Data foundation (`packages/data-foundation`)**: DuckDB + Python deterministic ETL pipeline with SHA-256 capture receipts, strict Zod/schema validation, and immutable manifest provenance.
