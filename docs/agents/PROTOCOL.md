# Agent session protocol

How any AI agent works in this repository. `AGENTS.md` is the constitution
(hard rules); this document is the operating loop; `LEARNINGS.md` is the
institutional memory that keeps known failure modes from burning tokens twice.

## Session spine

1. **Orient.** Read the applicable intent (`docs/intents/`), the boundary
   doc (`docs/architecture/BOUNDARIES.md`), and scan
   `docs/agents/LEARNINGS.md` for entries touching the surface you are about
   to change. Never debug blind inside known territory.
2. **Plan.** Non-trivial work gets an explicit plan with the owning source
   files named. Reusable packages never import app code.
3. **Implement.** Change the owning source. Migrate every caller; delete
   obsolete paths. Match surrounding code style; add comments only for
   constraints the code cannot express.
4. **Narrow test.** Exercise the real changed behavior first — the narrowest
   test or script that proves the change. Compilation alone is not evidence.
5. **Gate.** `mise run check` is the deterministic gate for every change;
   `mise run verify` when anything browser-, map-, API-, PWA-, or
   perf-facing changed. Format touched files (`biome check --write`) before
   running the gate — format failures inside a gate run are wasted cycles.
6. **Wrapup.** Sync `docs/ROADMAP.md` with newly discovered loose ends; if a
   failure pattern appeared twice, capture it with the
   `operational-learning` skill before finishing. Commit in coherent units.

## Evidence rules

- Evidence is machine-readable. Proofs land under `.local/verification/`
  (screenshots, JSON receipts, server logs); `.local/` is gitignored, the
  durable summary goes in the owning doc or intent as a dated note.
- Every gate must pass on its own terms. Never waive, skip, or weaken a
  failing gate in prose; fix the cause or record a dated ROADMAP entry if
  the failure is environmental.
- Database safety: never reset or drop persistent local data without
  inspecting contents first; apply named Payload migrations before running
  or validating changed apps.

## Token-efficiency rules

- Use only root `mise run` entrypoints. `pnpm` is not on PATH by default —
  use `mise exec -- pnpm` when a raw call is unavoidable.
- One gate failure diagnostic at a time: read the failing step's output
  fully, fix, re-run the narrow step before re-running the whole gate.
- Parallelize independent work (subagents, separate lanes) rather than
  serializing; never re-derive a fact that is already in AGENTS.md, the
  intents, or LEARNINGS.md.
- Long-running servers are background tasks with explicit ports; free the
  port when finished (`fuser -k <port>/tcp`). verify.sh enforces its own
  port hygiene; ad-hoc servers are the agent's responsibility.

## Known-failure discipline

- A failure that has occurred before is in LEARNINGS.md with a guardrail.
  If you hit a failure twice in this repository and it is not recorded,
  capture it before wrapup (see the `operational-learning` skill).
- Guardrail substrates, strongest first: `doctor` (config gate),
  `check`/`verify` (lane gates), `skill` (enforced procedure), `procedural`
  (this document). Prefer automating over documenting.
