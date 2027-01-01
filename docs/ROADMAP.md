# Lunas roadmap

## Active focus — Clean platform launch (`lunas.sammatuba.com`)

1. **Standalone Lunas repository** — Migrated off the legacy `templates` monorepo, stripped unrelated apps (`doctor-colonics`, `@repo/booking`, Payload/Postgres), and promoted `apps/web`, `apps/mcp`, and `apps/og` to first-class workspace packages.
2. **Marketplace-ready MCP server (`apps/mcp`)** — Streamable HTTP JSON-RPC with mandatory MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), canonical `lunas.sammatuba.com` citation URLs in every result, alias-aware region/province matching, `list_categories` tool, `/health`, and `/.well-known/mcp/server-card.json` discovery. Packaging templates in `extensions/` for ChatGPT App Directory, Claude Connectors Directory, Gemini CLI Extensions, and the Official MCP Registry.
3. **Programmatic SEO & AEO authority (`apps/web`)** — Indexable category hub pages (`/categories/[slug]`), regional hub pages (`/regions/[slug]`), MCP documentation page (`/mcp-server`), trust/policy pages (`/privacy`, `/terms`), upgraded `/llms.txt` + `/llms-full.txt`, and `ItemList` / `BreadcrumbList` / `CollectionPage` JSON-LD while staying cleanly inside Cloudflare Workers' 20,000-file asset budget.

## A guide for people who are sick, 2027-01-01

Until now Lunas was a directory: the first screen was text, and finding care meant knowing the words for it. It is now built around two questions, what do you need and where are you.

- **Home**: 911, the search, “Near me” and eight picture tiles fit the first phone screen. Typed phrases such as “dog bite cebu city” or “kagat ng aso” open the right list.
- **Near me works everywhere.** Nine in ten facilities have no coordinates, so ranking by distance alone hid them. The browser now finds the visitor's city, shows the closest mapped facilities first and then the whole city. The position itself is never sent.
- **Emergency words**: “heart attack”, “hirap huminga” and about 80 more put “Call 911” above a list of hospitals. Before, such a search said “nothing found”.
- **Forgiving search**: hospital nicknames (PGH, NKTI), missing apostrophes (st lukes), small spelling errors (dasmarinyas) and whole sentences work. Of towns that share a name, the one with the most facilities opens.
- **Numbers that connect**: cards dial a number with its area code first. 94 hospitals whose DOH number is out of date, PGH among them, use the number in the PhilHealth list.
- **Free help**: 11 guides explain what PhilHealth and the law give, what it costs, the steps and what to bring. The rules for GAMOT (free medicine) and YAKAP (free check-up) are the ones that took effect today.
- **Emergency**: 911 in one tap, danger signs, the right to care without a deposit, and other hotlines. It opens without a signal.
- **English and Filipino** on every page, with a Listen button where the phone has a voice for the language.
- **AI agents** read the same words: `get_care_guide` on the MCP server, a Markdown copy of each guide, FAQ structured data, and links such as `/?category=dialysis&place=cebu-city` that open a list directly.

Removed: the daily featured cards with their optional Google photos (and the Google addresses in the content policy), the statistics on the home page, and the long filter panel. Category and region pages show 24 facilities instead of 60.

**Size limits**: every page now loads less, so the limits for scripts, fonts and totals went down with `mise run perf:ratchet` (home from 1,389 KB to about 320 KB). One went up by decision: the HTML of `/about` from 13 KB to 17 KB, because the header, footer and emergency links are in two languages.

**Before the guides are promoted**, they need a native Filipino reader, a clinician for the first-aid and danger-sign wording, and test calls to 1555, 1553, 143, 1383 and the poison centre. Check them again when PhilHealth publishes a circular, and each January.

## Browser review on 2026-12-30

At 320 pixels, long province names, contact details and setup commands fit the screen. The sticky header hides scrolled text and underlines the current page. The footer labels the theme selector and keeps the selection legible while the colors change. With browser storage blocked, the selection lasts until the next page loads.

Search opens with the chosen region or category. Only groups with more than one category show a second row of filters. Each category shows how many facilities have coordinates. Seven categories in this release have none. With JavaScript off, visitors can follow category and region previews to a facility and expand its full record. Search and maps need JavaScript.

On phones, the introduction opens under “What the registry shows” so the search field and location button fit on the first 320 × 740 screen. Directory links take visitors to the search field below the sticky header. The location button uses its visible text as its accessible name, including while the browser checks for a location.

The browser tests covered 24 screen widths. Chromium and WebKit both passed the 320-pixel checks with scripts off. The screenshots are in `.local/verification/` under `lunas-browser-pass/` (18), `lunas-dark-pass/` (8), `lunas-phone-pass/` (13) and `lunas-search-pass/` (4). The country map still has faint coastlines and no place labels at its initial zoom.

## Browser review on 2026-12-25

The mobile list and map switch clears the location button. Search shows a keyboard focus ring. The first map view waits for the camera and tiles before announcing that it loaded. The desktop map capture waits for the second search to fit its circles inside the frame. Category and facility captures wait for the map to load. The reuse notes on the About page wrap at the same width as the source notes.

All 18 light and eight dark captures passed visual review. Local receipts live in `.local/verification/lunas-browser-pass/` and `.local/verification/lunas-dark-pass/`.

## Next milestones (post-launch)

- **Directory submissions**: submit to ChatGPT, Claude Connectors, Gemini Extensions, and the Official MCP Registry, once the server card and `extensions/` manifests are validated against each directory's current format.
- **Next official release**: decided 2026-12-23, facilities stay listed when a PhilHealth date passes, because publications lag; the registry changes only when PhilHealth or DOH publishes a new release. The public wording stays "may have been renewed". There is no scheduled check, by choice: run `mise run data:capture --check` by hand (it covers PhilHealth, not DOH), and when lists change follow `.agents/skills/facility-data-refresh/SKILL.md`. The capture refuses a new, renamed or missing list, so a changed line-up needs a decision in `extract_lists.py`.
- **Cross-source reconciliation**: `apps/web/data/doh-philhealth-unmatched.csv` holds 25 DOH facilities left separate. For 21 of them PhilHealth lists the same name and city, but not as a hospital; merging those needs a rule for a hospital PhilHealth does not list as one.
- **Release order**: seed D1 before deploying `lunas-mcp` when the table's columns change; the seed recreates the table. Delete `apps/web/out` before `mise run web:deploy`: it reuses any build made for the production address, even one older than the data.
- **Scale beyond 20,000 static files (if needed)**: evaluate edge-cached HTML rendering from the shared D1 database for long-tail city × category programmatic SEO pages (eliminates both the 20k asset cap and 40-minute full static uploads).
