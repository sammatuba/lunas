# Implementation intent: Lunas platform launch, MCP marketplace readiness, and SEO/AEO authority

Status: Active
Owner: sammatuba
Created: 2026-12-19
Domain: `https://lunas.sammatuba.com`

## Outcome

Establish **Lunas** as a clean, standalone Philippine healthcare facility directory and AI-native reference server hosted on `lunas.sammatuba.com`:

1. **Clean repository**: Dedicated workspace at `/home/sammatuba/projects/ps/lunas` (`git@github.com:sammatuba/lunas.git`) with zero legacy template, Payload CMS, or booking dependencies.
2. **Marketplace-ready remote MCP server (`apps/mcp`)**: Streamable HTTP endpoint at `https://lunas.sammatuba.com/mcp` meeting ChatGPT App Directory, Claude Connectors Directory, Gemini CLI/Enterprise, and Official MCP Registry technical requirements:
   - Mandatory MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on every tool.
   - Canonical `https://lunas.sammatuba.com/facilities/{id}` citation URLs and explicit provenance in tool responses.
   - Alias-aware region/province search (e.g., `NCR`, `Metro Manila`, `CALABARZON`, `Cebu`), category enum guidance, and a dedicated `list_categories` discovery tool.
   - Machine-readable `/.well-known/mcp/server-card.json`, `/health`, and packaging manifests under `extensions/` (`gemini`, `chatgpt`, `claude`, `mcp-registry`).
3. **SEO & AEO reference surface (`apps/web`)**:
   - Indexable programmatic discovery hubs for all 26 care categories (`/categories/[slug]`) and all recorded regions (`/regions/[slug]`) with `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD and internal links to facilities.
   - Public trust & integration pages (`/mcp-server`, `/privacy`, `/terms`) required by marketplace reviewers and E-E-A-T authority.
   - Upgraded `/llms.txt` and `/llms-full.txt` documenting the web pages, hub routes, guides, and live MCP server.
   - Total static export remains strictly under Cloudflare Workers' 20,000-file asset cap.

4. **Usable by people who are sick, worried or new to this (added 2027-01-01)**:
   - The first phone screen shows 911, the search, a way to say where you are, and the first needs. No text comes before them.
   - At most two questions lead to a list, in English or Filipino, by picture, by typing or by location.
   - Guides explain PhilHealth and legal benefits, free medicine included, with cost, steps, what to bring and sources.
   - AI agents get the same guides and names through MCP, Markdown and structured data.

## Safety & provenance constraints

- Every facility fact on web, JSON-LD, OG cards, `/llms.txt`, and MCP responses derives strictly from receipted official DOH NHFR and PhilHealth records — never fabricate operating hours, coordinates, or current-accreditation guarantees.
- Guides repeat official circulars, laws and agency pages, with sources and the date they were checked. They never tell anyone to delay care.
- No user accounts, cookies, analytics, or personal data collection; browser geolocation stays strictly on-device.
- PMTiles byte ranges and HTTP `206` responses bypass service-worker caches.
- `lunas-web`, `lunas-mcp`, and `lunas-og` stay isolated Cloudflare Workers.

## Acceptance checks

1. `mise run check` exits 0 (Biome format, Oxlint type-aware, TypeScript across all packages & workers, Ruff + Pytest on `data-foundation`, unit tests across `contracts`/`maps`/`mcp`/`og`, integration suite on `web`, `agent:doctor`, `agent:learnings`, and artifact manifest verification).
2. `apps/mcp` unit suite verifies MCP `initialize`, `tools/list` annotations on all 6 tools, canonical `facilityUrl` emission, alias-aware region/province matching, `list_categories`, `registry_summary`, `/.well-known/mcp/server-card.json`, and `/health`.
3. `apps/web` static export builds cleanly under 20,000 files with category hubs, region hubs, `/mcp-server`, `/privacy`, `/terms`, `/llms.txt`, `/llms-full.txt`, and updated sitemaps.
4. `mise run verify` exits 0 (Playwright desktop + mobile e2e incl. SEO/hub assertions, 206 basemap byte-range smoke, Lighthouse a11y/SEO/best-practices ≥ 0.95, and transfer budgets green).
