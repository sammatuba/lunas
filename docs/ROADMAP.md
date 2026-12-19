# Lunas roadmap

## Active focus — Clean platform launch (`lunas.sammatuba.com`)

1. **Standalone Lunas repository** — Migrated off the legacy `templates` monorepo, stripped unrelated apps (`doctor-colonics`, `@repo/booking`, Payload/Postgres), and promoted `apps/web`, `apps/mcp`, and `apps/og` to first-class workspace packages.
2. **Marketplace-ready MCP server (`apps/mcp`)** — Streamable HTTP JSON-RPC with mandatory MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), canonical `lunas.sammatuba.com` citation URLs in every result, alias-aware region/province matching, `list_categories` tool, `/health`, and `/.well-known/mcp/server-card.json` discovery. Packaging templates in `extensions/` for ChatGPT App Directory, Claude Connectors Directory, Gemini CLI Extensions, and the Official MCP Registry.
3. **Programmatic SEO & AEO authority (`apps/web`)** — Indexable category hub pages (`/categories/[slug]`), regional hub pages (`/regions/[slug]`), MCP documentation page (`/mcp-server`), trust/policy pages (`/privacy`, `/terms`), upgraded `/llms.txt` + `/llms-full.txt`, and `ItemList` / `BreadcrumbList` / `CollectionPage` JSON-LD while staying cleanly inside Cloudflare Workers' 20,000-file asset budget.

## Next milestones (post-launch)

- **Live Cloudflare cutover to `lunas.sammatuba.com`**: deploy `lunas-web`, `lunas-mcp`, and `lunas-og` to `sammatuba.com` zone routes, verify live TLS + `206` basemap ranges + `/mcp` + `/og/*`, and submit to ChatGPT, Claude Connectors, Gemini Extensions, and Official MCP Registry.
- **Data freshness & cross-source reconciliation**:
  - Re-check DOH NHFR ArcGIS access and PhilHealth Birthing Homes (`MCP_073126.pdf`) on next capture cycle.
  - Design a reviewed, auditable NHFR ↔ PhilHealth cross-source matching rule so coordinate-bearing NHFR records enrich with PhilHealth accreditation categories without fabricating coordinates or merging ambiguous facilities.
- **Scale beyond 20,000 static files (if needed)**: evaluate edge-cached HTML rendering from the shared D1 database for long-tail city × category programmatic SEO pages (eliminates both the 20k asset cap and 40-minute full static uploads).
