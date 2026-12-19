---
name: browser-pass
description: Drive the production build in a real browser, capture screenshots with error capture, and review them for visual acceptance.
---

Use when acceptance criteria name rendered pages, when a UI change is
behavioral, or after any change to shared presentation code
(`@lunas/maps`, layout, theme). Compile-only evidence is never enough for
browser surfaces.

1. Build the owning app for production: `pnpm --filter @lunas/web build`.
   If Turbopack fails on a postcss loader TypeError, check
   `docs/agents/LEARNINGS.md` L-001 before anything else.
2. Free the app's port first (`fuser -k <port>/tcp`), then start the server
   as a background task with the app env sourced
   (`set -a && source apps/<app>/.env && set +a`). Confirm with a curl
   before proceeding.
3. Run the app's screenshot pass (`apps/web/scripts/visual-pass.ts` via
   tsx): it must capture
   every acceptance-relevant state on desktop and mobile viewports, record
   console errors, page exceptions, and failed responses, and write
   screenshots plus a summary under `.local/verification/<app>-browser-pass/`.
4. Inspect the summary first: zero console errors, zero page errors, zero
   failed responses is the baseline. Any error is a finding even if the
   screenshots look right.
5. Review every screenshot. Full-page captures of very long lists are
   useless — capture index pages per viewport and detail pages full-page.
   Known-accepted artifacts for map pages: a modest gray strip at the far
   east edge of the initial Philippines fit (beyond the bounded basemap
   archive) and the "Map loaded." status pill.
6. For acceptance decisions, run a fresh visual-review pass over the
   screenshots with evidence-backed per-image verdicts against
   `docs/architecture/VISUAL-STANDARD.md` (the open design standard is the
   acceptance bar); use an independent judge reviewer (subagent or second
   harness session) that reads only the standard plus the screenshots — never
   the implementer's own claims — and fix findings and re-run the pass until
   every state passes. Re-judge after any fix; a stale receipt is a finding
   (confirm the state in the served HTML before failing it, see L-022).
7. Record the result as a dated note in the owning intent or
   `docs/ROADMAP.md`, naming the receipts directory.

Output contract: receipts directory path, error summary (expected: none),
and the final per-state acceptance result.
