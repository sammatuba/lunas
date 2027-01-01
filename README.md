# Lunas

**Lunas** (`https://lunas.sammatuba.com`) helps people in the Philippines find care: tap what you need, say where you are, and call. It also explains, in English and Filipino, what PhilHealth pays and how to get it. Behind it is an open, provenance-backed directory and remote **Model Context Protocol (MCP)** server covering **15,100+ facilities** across **26 care categories** — hospitals, animal bite treatment centers, dialysis, maternity, TB-DOTS, YAKAP primary care, GAMOT pharmacies, clinical laboratories, and more.

Every record mirrors official Philippine **DOH National Health Facility Registry (NHFR)** and **PhilHealth** accredited-facility lists, backed by SHA-256 capture receipts. Where both record the same facility, DOH values lead, PhilHealth fills the blanks, and differing values stay visible.

## Surfaces

| Surface | Path | Production URL | Stack |
|---|---|---|---|
| Web Directory & PWA | `apps/web` | `https://lunas.sammatuba.com` | Next.js static export in English and Filipino, bounded Worker search with on-device distance ranking, benefit guides and an emergency page that open offline, MapLibre + Protomaps PMTiles, Cloudflare Workers Static Assets + R2 |
| Remote MCP Server | `apps/mcp` | `https://lunas.sammatuba.com/mcp` | Streamable HTTP JSON-RPC 2.0 on Cloudflare Workers + D1 |
| Dynamic OG Cards | `apps/og` | `https://lunas.sammatuba.com/og/facilities/{id}` | `resvg-wasm` + Cloudflare Workers + D1 |
| Discovery & AEO | `apps/web/public` & `postbuild` | `/llms.txt`, `/llms-full.txt`, `/emergency.md`, `/benefits/{guide}.md`, `/.well-known/mcp/server-card.json`, `/sitemap.xml` | Static build artifacts from verified registry manifests and the guides |

## Connecting Lunas MCP

- **Remote Streamable HTTP endpoint**: `https://lunas.sammatuba.com/mcp`
- **Server Card**: `https://lunas.sammatuba.com/.well-known/mcp/server-card.json`
- **Tools** (all read-only, idempotent, public):
  - `search_facilities` — search by text, category slug, region/province (alias-aware for NCR / Metro Manila / CALABARZON / etc.), ownership, or service capability
  - `get_facility` — fetch one facility by DOH NHFR or PhilHealth registry ID with canonical web URL
  - `find_facilities_near` — haversine nearest-facility lookup within the Philippines
  - `list_categories` — inspect all 7 care groups and 26 valid category slugs with live counts
  - `get_care_guide` — what PhilHealth pays, who can use it, the steps and what to bring, or the emergency page; `en` or `fil`, with sources
  - `registry_summary` — registry totals, category counts, build timestamp, and full official source provenance
- **Marketplace & Extension Packages**: see `extensions/` for ChatGPT, Claude Connectors, Gemini CLI (`extensions/gemini/`), and Official MCP Registry (`extensions/mcp-registry/server.json`).

## Care guides

`packages/care-guides` holds the words the website, `/llms.txt` and the MCP server share: the plain name and pictogram of every category, 11 benefit guides, the danger signs and the hotlines, each in English and Filipino. Every guide lists its official sources and the date they were checked (`GUIDES_CHECKED`). Check them again whenever PhilHealth publishes a circular, and each January.

## Development

```bash
mise run bootstrap      # install locked Node/pnpm/Python/uv deps
mise run check          # deterministic lint, format, typecheck, unit/int, doctor, provenance verify
mise run web:dev        # local web dev server at http://localhost:3003
mise run mcp:seed       # build & seed local D1 for MCP
mise run mcp:dev        # local MCP server at http://127.0.0.1:8790/mcp
mise run verify         # full production build + Playwright e2e + Lighthouse budgets
```

Made by [Sam Matuba](https://sammatuba.com).

## Credit and reuse

Links, reviews and short credited quotes are welcome. Please [ask before reusing](LICENSE)
original code, design assets or publications. Earlier MIT copies retain their permissions.
