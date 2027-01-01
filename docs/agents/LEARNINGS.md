# Operational learnings ledger

Institutional memory for failure modes in Lunas. Validated by `mise run agent:learnings`.

Entry format (one `##` block per learning):

```
## L-NNN: <short title>
- Date: YYYY-MM-DD
- Symptom: <what the agent observes when this bites>
- Root cause: <the actual mechanism>
- Resolution: <what was done>
- Guardrail: <substrate> — <path or command that enforces it>
- Status: automated | procedural
```

---

## L-001: Turbopack build fails with postcss loader TypeError
- Date: 2026-08-30
- Symptom: `next build` dies with `TypeError: __turbopack_context__.a is not a function` pointing at a generated `postcss.config.js_.loader.mjs`.
- Root cause: Turbopack mis-handles ESM PostCSS configs stored as `.js`.
- Resolution: Always use `postcss.config.mjs`.
- Guardrail: doctor — scripts/agent-doctor.mjs
- Status: automated

## L-002: Orphaned local server serves a stale build
- Date: 2026-08-30
- Symptom: e2e tests intermittently hit stale chunks or `EADDRINUSE`.
- Root cause: Killing a wrapper shell can leave a listening server bound to port 3003.
- Resolution: `scripts/verify.sh` identifies and reaps stale repo static servers before starting and in its EXIT trap.
- Guardrail: verify — scripts/verify.sh
- Status: automated

## L-006: Gate runs wasted on formatting failures
- Date: 2026-08-30
- Symptom: `mise run check` fails on a Biome format diff in newly edited files.
- Root cause: Biome runs early and enforces strict formatting/import order.
- Resolution: Run `pnpm exec biome check --write` on touched files before running full gates.
- Guardrail: procedural — docs/agents/PROTOCOL.md
- Status: procedural

## L-007: oxlint scans build output and fails with thousands of errors
- Date: 2026-08-30
- Symptom: oxlint reports thousands of errors in generated output.
- Root cause: Build output directories missing from `ignorePatterns`.
- Resolution: `.oxlintrc.json` must ignore `.next`, `out`, `.local`, `dist`, `build`, `node_modules`, and `.venv`.
- Guardrail: doctor — scripts/agent-doctor.mjs
- Status: automated

## L-008: Vitest unit tests fail on lint or missing browser APIs
- Date: 2026-08-30
- Symptom: Untyped `vi.fn()` fails `--deny-warnings`; jsdom lacks `ResizeObserver`.
- Root cause: Oxlint vitest rules require typed mocks; jsdom omits `ResizeObserver`.
- Resolution: Type `vi.fn<(x: T) => R>()` explicitly and stub `ResizeObserver` where needed.
- Guardrail: procedural — docs/agents/LEARNINGS.md
- Status: procedural

## L-009: Performance budgets ratcheted from mismatched reports
- Date: 2026-08-30
- Symptom: Route budgets tighten incorrectly or fail audits.
- Root cause: Shared `.lighthouseci/` reports mix runs across apps or eras.
- Resolution: `scripts/perf-audit.sh` isolates reports under `.local/lhci/<app-slug>/`.
- Guardrail: verify — scripts/perf-audit.sh
- Status: automated

## L-011: `pnpm: command not found` in direct shell calls
- Date: 2026-08-30
- Symptom: Direct shell commands fail because `pnpm` is mise-managed.
- Root cause: `pnpm` lives inside mise's shims/environment.
- Resolution: Use `mise run` entrypoints or `mise exec -- pnpm ...`.
- Guardrail: procedural — AGENTS.md
- Status: procedural

## L-012: Git history surgery overwrote uncommitted work
- Date: 2026-08-30
- Symptom: Working files silently reverted during git reconstruction.
- Root cause: Extracting files into a live working tree without staging or temp worktree isolation.
- Resolution: Never overwrite working files in place; verify after any git surgery with the owning test suite.
- Guardrail: procedural — docs/agents/PROTOCOL.md
- Status: procedural

## L-013: Recreating stateful MapLibre instances from data props
- Date: 2026-08-30
- Symptom: Filtering collapses the map view or flashes gray canvas.
- Root cause: Putting mutable data props in the map initialization effect dependencies.
- Resolution: Separate map init effect from source data swap (`source.setData`) and attach a `ResizeObserver`.
- Guardrail: procedural — docs/agents/LEARNINGS.md
- Status: procedural

## L-014: mise task surface drift breaks agent-doctor
- Date: 2026-08-30
- Symptom: `mise run agent:doctor` fails after adding or renaming a task.
- Root cause: Doctor enforces lockstep between `mise.toml`, `scripts/agent-doctor.mjs`, and `AGENTS.md`.
- Resolution: Update all three files together whenever adding or removing a root task.
- Guardrail: doctor — scripts/agent-doctor.mjs
- Status: automated

## L-015: Substring button locators match generated facility names
- Date: 2026-08-31
- Symptom: Playwright `getByRole('button', { name: 'Map' })` hits strict-mode collisions with facility names like "MAPANDAN COMMUNITY HOSPITAL".
- Root cause: Playwright string `name` matches case-insensitive substrings by default.
- Resolution: Use `exact: true` or explicit accessible labels for short toggle buttons.
- Guardrail: procedural — apps/web/tests/e2e/frontend.e2e.spec.ts
- Status: procedural

## L-017: MapLibre DOM overlays need maplibre-gl.css imported by the maps package
- Date: 2026-09-05
- Symptom: Zoom controls and HTML markers render unpositioned behind the map canvas.
- Root cause: Missing `maplibre-gl/dist/maplibre-gl.css` import.
- Resolution: `packages/maps/src/client.tsx` owns the CSS import; doctor enforces it.
- Guardrail: doctor — scripts/agent-doctor.mjs
- Status: automated

## L-023: Bulk sed renames corrupt template literals and regexes
- Date: 2026-11-07
- Symptom: Mass `sed` replacements drop braces or corrupt regex/template literals.
- Root cause: Line-oriented regex replacement ignores JS/TS syntax.
- Resolution: Use targeted edits and run `tsc --noEmit` immediately after any multi-file rename.
- Guardrail: procedural — docs/agents/PROTOCOL.md
- Status: procedural

## L-024: Warm-cached documents distort lhci document ratchets
- Date: 2026-11-08
- Symptom: `lhci collect` measures near-zero repeat document transfer and ratchets dishonest budgets.
- Root cause: Pre-trace warm visits cache documents; `PERF_RATCHET_SKIP_TYPES=document` protects cold document budgets.
- Resolution: Use fresh Chrome profiles per audit and keep `PERF_RATCHET_SKIP_TYPES=document` on `perf:ratchet`.
- Guardrail: procedural — scripts/performance/ratchet.ts
- Status: procedural

## L-025: Trust the kernel socket table and identify before killing port listeners
- Date: 2026-11-10
- Symptom: Stale static servers survive `fuser`/`pkill` and serve old bundles.
- Root cause: Process-name greps miss re-parented servers; blind kills risk killing unrelated services.
- Resolution: `scripts/verify.sh` inspects `ss -tlnp` + `/proc/<pid>/cmdline`, reaps only our `static-server.mjs`, and refuses unknown holders.
- Guardrail: procedural — docs/agents/PROTOCOL.md
- Status: procedural

## L-026: Self-hosting DuckDB-WASM — bundle variant, instantiate URL, SQL quoting
- Date: 2026-11-11
- Symptom: DuckDB-WASM fails silently on Chromium when using MVP bundle, raw bytes in `instantiate()`, or double-quoted SQL literals.
- Root cause: Chromium expects the EH bundle, `instantiate()` requires a blob/http URL, and DuckDB string literals are single-quoted with `ESCAPE '\'`.
- Resolution: Ship split EH wasm parts, pass a blob URL, and quote literals via `sqlString()`.
- Guardrail: check — apps/web/tests/e2e/frontend.e2e.spec.ts
- Status: automated

## L-027: lhci assert must run before moving reports out of ./.lighthouseci
- Date: 2026-11-11
- Symptom: `lhci assert` reports "0 URL(s), 0 total run(s)" and exits 0.
- Root cause: Moving LHRs before `lhci assert` leaves the assertion directory empty.
- Resolution: Order is collect → assert → move to per-run dir → check-budgets.
- Guardrail: check — scripts/perf-audit.sh
- Status: automated

## L-028: Payload-stripped static export must navigate as an MPA
- Date: 2026-11-11
- Symptom: `next/link` fetches stripped `__next._tree.txt` RSC payloads and logs 404s.
- Root cause: Stripping `.txt` payloads to stay under 20k files is incompatible with Next SPA navigation.
- Resolution: Use plain `<a>` links across internal navigation; e2e asserts zero `__next` requests.
- Guardrail: verify — apps/web/tests/e2e/frontend.e2e.spec.ts
- Status: automated

## L-029: Never mask gate exit codes in shell pipelines
- Date: 2026-11-11
- Symptom: `cmd | tail` or trailing `echo` turns failed gates into exit 0.
- Root cause: Missing `pipefail` or unconditional trailing commands hide failure status.
- Resolution: Run gates standalone with `set -euo pipefail`.
- Guardrail: procedural — docs/agents/PROTOCOL.md
- Status: procedural

## L-030: Clean WSL chrome-launcher profile directory leaks
- Date: 2026-11-12
- Symptom: `C:*` or `\\wsl.localhost\...` directories appear at repo root after Lighthouse.
- Root cause: `chrome-launcher` under WSL occasionally resolves Windows-style temp paths relative to cwd.
- Resolution: `scripts/perf-audit.sh` removes leaked profile dirs and `.gitignore` blocks them.
- Guardrail: check — scripts/perf-audit.sh
- Status: automated

## L-031: Check host idleness before bisecting browser-stage e2e crashes
- Date: 2026-11-18
- Symptom: Interaction e2e tests crash across all builds when host load or `/tmp` usage is saturated.
- Root cause: Chromium renderer instability under heavy box load or `/tmp` exhaustion.
- Resolution: `scripts/verify.sh` emits a load/`/tmp` preflight warning before browser stages.
- Guardrail: check — scripts/verify.sh
- Status: automated

## L-032: R2 large-archive upload caps and etag-bound skip checks
- Date: 2026-11-18
- Symptom: `wrangler r2 object put` rejects >300 MiB archives; edge rejects >304 MiB single PUTs.
- Root cause: Single-request size limits require multipart upload with shared 64 MiB `PART_SIZE`.
- Resolution: `cf-deploy.mjs` skips unchanged objects using size + content MD5 / composite multipart ETag and falls back to the ephemeral uploader worker.
- Guardrail: check — apps/web/scripts/cf-deploy.mjs
- Status: automated

## L-033: Stage per-run Lighthouse reports and budget idle DuckDB pre-warm explicitly
- Date: 2026-11-18
- Symptom: Pooled historical LHRs and idle DuckDB pre-warm races cause 60x transfer budget swings.
- Root cause: `check-budgets` pooled prior runs and `/` pre-warms DuckDB at idle by design.
- Resolution: `perf-audit.sh` evaluates budgets against a fresh `runs/<ts>/` directory and `/` budgets explicitly account for the boot-inclusive total.
- Guardrail: check — scripts/perf-audit.sh
- Status: automated

## L-034: A list extractor must prove it read the whole list
- Date: 2026-12-22
- Symptom: The antenatal list published 1,908 of its 3,221 rows, none with a province, so each became a duplicate facility.
- Root cause: Section headers split that PDF's tables, the lower pieces repeat no column header, and the parser skipped them with only a diagnostic line.
- Resolution: `extract_lists.py` reads split and overflow tables by their own headers and writes nothing unless rows run 1..N with a region and province.
- Guardrail: check — apps/web/scripts/philhealth/test_extract_lists.py
- Status: automated

## L-035: Compare a new capture's ids before publishing it
- Date: 2026-12-22
- Symptom: PhilHealth's December YAKAP and GAMOT lists print "LAS PIÃ‘AS" for "LAS PIÑAS", so every facility with an Ñ got a new id.
- Root cause: The source double-encoded its text, and ids derive from names and cities; the files were also replaced in place under the same names.
- Resolution: `extract_lists.py` decodes exactly the known forms back and stops on any other broken character; `capture_lists.py` compares content, not file names.
- Guardrail: check — apps/web/scripts/philhealth/test_extract_lists.py
- Status: automated

## L-036: A deploy must not wait forever, or go out without the map
- Date: 2026-12-23
- Symptom: `web:deploy` stood still for 25 minutes after a good build; had the stuck command been killed alone, the site would have deployed without its map.
- Root cause: pnpm's launchers call `wslpath` on WSL, which hangs when Windows does not answer; `cf-deploy.mjs` treated any bucket failure as "R2 not enabled".
- Resolution: `scripts/bin/wslpath` fails at once inside `mise` commands; `cf-deploy.mjs` limits how long wrangler may run and stops when the bucket or map upload fails.
- Guardrail: check — apps/web/scripts/cf-deploy.mjs
- Status: automated

## L-037: Distance ranking hides facilities that have no coordinates
- Date: 2027-01-01
- Symptom: “Near me” showed the same few places. Nine in ten facilities, PhilHealth-only clinics above all, never appeared.
- Root cause: Only DOH hospital records carry coordinates, and the nearby list was ranked by distance alone.
- Resolution: `utilities/places.ts` groups the recorded city names, the browser picks the visitor's city, and the list is the closest mapped facilities followed by the whole city.
- Guardrail: check — apps/web/tests/int/places.int.spec.ts
- Status: automated

## L-038: Recorded phone fields are text, not numbers
- Date: 2027-01-01
- Symptom: Call links dialled nothing, or two numbers joined together.
- Root cause: One field may hold several numbers, a local extension, a country code without its area code, or a Metro Manila number from before the eighth digit.
- Resolution: `packages/care-guides/src/phone.ts` reads each number it can prove complete and shows the rest as recorded text. It never adds a missing digit. When the DOH number is incomplete, the matched PhilHealth record's number is offered. The website and the MCP server share these rules.
- Guardrail: check — apps/web/tests/int/phone.int.spec.ts
- Status: automated

## L-039: A page saved by its full address keeps searches on a shared phone
- Date: 2027-01-01
- Symptom: The offline cache held one copy of the home page for every search, HIV and TB searches included.
- Root cause: The service worker stored each navigation under its full URL, query included. A saved response also keeps its address in `response.url`, so saving it under a clean path was not enough.
- Resolution: `public/sw.js` saves only a fixed list of pages, never one opened with a query, and never a facility or category page.
- Guardrail: check — apps/web/tests/e2e/frontend.e2e.spec.ts
- Status: automated

## L-040: A not-found page inside a route group is never published
- Date: 2027-01-01
- Symptom: Every dead link showed Next's bare “404 This page could not be found”, in English, without the header or 911.
- Root cause: The root layout lives in `(frontend)`, so `(frontend)/not-found.tsx` serves only that group. The static export writes `404.html` from a global page, which did not exist.
- Resolution: `app/global-not-found.tsx` wraps the same page in the layout, with `experimental.globalNotFound` on.
- Guardrail: check — apps/web/tests/e2e/frontend.e2e.spec.ts
- Status: automated

## L-041: Test the words of a frightened person, not the words of the directory
- Date: 2027-01-01
- Symptom: “heart attack” and “stroke” answered “0 places found. Check the spelling.”
- Root cause: The search knew categories, places and names. Nobody had typed an emergency into it.
- Resolution: `matchEmergency` in `packages/care-guides` recognises the danger signs in English and Filipino, and the results lead with 911.
- Guardrail: check — apps/web/tests/int/discovery.int.spec.ts
- Status: automated

## L-042: An emergency decides first, on every surface
- Date: 2027-01-01
- Symptom: The MCP server answered “snake bite” with the rabies washing advice, and “fever and seizure” with check-up clinics and no 911. The website did better with the same words.
- Root cause: The website checked for an emergency before the kind of care, and the MCP server only after it. Snakes matched the word “bite”.
- Resolution: `matchEmergency` and `emergencyNeed` in `packages/care-guides` decide for both. Small words are skipped, so “hindi siya makahinga” counts too.
- Guardrail: check — apps/mcp/tests/mcp.test.ts
- Status: automated

## L-043: Never add an area code that the region contradicts
- Date: 2027-01-01
- Symptom: The Call button of a Quezon City hospital dialled a Davao number, made from “8246-21111”.
- Root cause: Nine digits that start like a provincial area code got a leading zero, also in Metro Manila and for ranges such as “471-1881-85”.
- Resolution: `packages/care-guides/src/phone.ts` reads the region first and cuts ranges and extensions before it counts digits. Compare all records before and after any change to these rules.
- Guardrail: check — apps/web/tests/int/phone.int.spec.ts
- Status: automated
