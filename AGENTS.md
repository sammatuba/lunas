# Lunas repository operating contract

<!-- ESTATE:START -->
## Is this the right project?

**Lunas**: A live public directory of more than 15,100 Philippine health facilities, built from official DOH and PhilHealth records.

Status: active.

Belongs here:

- The health facility website, its MCP server and its share images
- Capturing, matching and rebuilding DOH and PhilHealth data
- Submitting the MCP server to app directories

Goes somewhere else:

- A post about Lunas: `../sammatuba`

If the request does not belong here, say so and name the right folder before you create or change a file.
Unsure, or starting something else, research included: `../AGENTS.md`.
Paths that start with `../` exist only on the owner's computer.

Read first: `README.md`, `docs/ROADMAP.md`, `docs/agents/LEARNINGS.md`.

Where the work stands: `../sammatuba/estate/records/lunas.md`, under Now. Update that section before you finish,
so that the next session can continue in any tool or account. It is the one file outside this folder that you may edit.
If your sandbox blocks it, ask for approval or give the owner the text.
<!-- ESTATE:END -->

## Purpose

**Lunas** (`https://lunas.sammatuba.com`) is a public-good, provenance-backed Philippine health facility directory and remote Model Context Protocol (MCP) reference server covering hospitals, animal bite treatment centers, dialysis, maternity, TB-DOTS, primary care, and 26 total PhilHealth/DOH care categories.

## Repository map

- `apps/web` (`@lunas/web`): static-export PWA in English and Filipino (`output: 'export'`): need-and-place search with on-device distance ranking, `/emergency`, benefit guides (`/benefits`), SEO/AEO hubs, and Cloudflare Worker R2 basemap range proxy (`lunas-web`).
- `apps/mcp` (`@lunas/mcp`): production remote MCP server (`lunas-mcp`) over Streamable HTTP + Cloudflare D1 for ChatGPT, Claude, Gemini, and MCP clients.
- `apps/og` (`@lunas/og`): dynamic 1200×630 OpenGraph card Worker (`lunas-og`) backed by D1 + `resvg-wasm`.
- `packages/contracts` (`@lunas/contracts`): runtime-neutral Zod schemas for facilities and provenance.
- `packages/care-guides` (`@lunas/care-guides`): plain names, pictograms and colours of the 26 categories, the PhilHealth guides, danger signs and hotlines, in both languages with sources. The website, `/llms.txt` and the MCP server all read it.
- `packages/maps` (`@lunas/maps`): reusable MapLibre/PMTiles map client, haversine geo utilities, and navigation hand-offs.
- `packages/data-foundation`: Python/DuckDB receipt verification, validation, and deterministic artifact build pipeline.
- `extensions/`: marketplace & registry manifests for ChatGPT, Claude Connectors, Gemini CLI Extensions, and the Official MCP Registry.
- `.local/`: ignored raw official captures with SHA-256 receipts, generated build artifacts, Lighthouse reports, and verification receipts.
- `docs/`: stack, boundaries, visual standard, operational protocol/learnings, roadmap, and Lunas implementation intent.

## Supported commands

Use root `mise run` entrypoints only (kept in lockstep with `mise.toml` and `scripts/agent-doctor.mjs`, see L-014):

- Core: `bootstrap`, `check`, `agent:doctor`, `agent:learnings`, `perf:audit`, `perf:ratchet`, `verify`
- Web lane: `web:dev`, `web:review`, `web:deploy`
- MCP lane: `mcp:seed`, `mcp:dev`, `mcp:deploy`
- OG lane: `og:dev`, `og:deploy`
- Data lane: `data:fixture`, `data:basemap`, `data:capture`, `data:archive`, `data:match`, `data:build`

`mise run check` is the fast deterministic gate. `mise run verify` is the production browser and Lighthouse gate.

## Ownership boundaries

- Apps (`apps/*`) may import shared packages (`packages/*`). Shared packages must never import app code.
- `@lunas/contracts` and `@lunas/care-guides` import no React, Next.js, Cloudflare Workers, or Node-only APIs.
- `@lunas/maps` and `packages/data-foundation` stay domain-neutral; source mappings and category taxonomy live under `apps/web/`.
- `apps/web/deployed-artifacts/facilities.json` is the complete committed registry index; `facilities-index.json` powers the Worker, and `facilities.parquet` is a build artifact. Keep all three out of public assets. Serve records through the app.

## Generated files

Never hand-edit generated Parquet, GeoJSON, PMTiles, manifests, `seed.sql`, `font-data.ts`, lockfiles, or Lighthouse receipts. Change source configuration and run the owning generator.

## Data provenance & safety invariants

- Official source files require a receipt with source URL, retrieval timestamp, license note, file list, and SHA-256. Never infer columns by position, silently discard invalid rows, resolve conflicting duplicate IDs quietly, or fabricate coordinates/hours/claims.
- Benefit guides repeat official circulars and pages: every amount, condition and hotline needs a listed source, and `GUIDES_CHECKED` moves only after checking them again. Never tell people to delay care.
- All public copy is written in English and Filipino (`<T en fil />`), following `docs/architecture/VISUAL-STANDARD.md`.
- Public facility claims on web, OG cards, JSON-LD, `/llms.txt`, and MCP responses must never exceed recorded registry fields.
- No accounts, tracking, cookies, or personal data collection; browser geolocation stays on-device (“near me” sends the city and asks for groups of facilities around it, never the position).
- PMTiles byte ranges and all HTTP `206` responses bypass service-worker caches.
- `apps/mcp`, `apps/og`, and `apps/web` deploy as isolated Cloudflare Workers so an error in one lane cannot take down the others.

<!-- MEOS-REPO:START -->
## MEOS installed

This is a MEOS repository; `.meos/repo.json` is its indicator.
At the first task in each session, run `bash ./meos start`
from the Git root (including when launched in a subdirectory), then read
[MEOS lifecycle](.meos/lifecycle.md). Follow the project's own routes and skills.
<!-- MEOS-REPO:END -->
