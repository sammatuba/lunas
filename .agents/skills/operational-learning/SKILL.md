---
name: operational-learning
description: Capture a recurring failure as a learning-ledger entry with a named, verified guardrail so the same failure never burns tokens twice.
---

Use when a failure pattern has occurred twice in this repository, or once if
the cost was high. Follow in order; do not skip the guardrail step.

1. Triage the failure to its mechanism, not its symptom. A fix without a
   root cause cannot produce a guardrail.
2. Apply the fix at the owning source. Confirm the narrow test that failed
   now passes.
3. Decide the guardrail substrate, strongest available:
   - `doctor` — the failure is preventable by inspecting repo configuration
     (file presence, config content, source patterns). Add a check to
     `scripts/agent-doctor.mjs`.
   - `verify` / `check` — the failure is only observable at build, server,
     or test time. Add the assertion to the owning lane script.
   - `skill` — the failure is procedural and belongs in a step-by-step
     checklist that agents are told to follow.
   - `procedural` — document in `docs/agents/PROTOCOL.md` or
     `docs/agents/LEARNINGS.md` only when nothing stronger is possible.
4. Add the entry to `docs/agents/LEARNINGS.md` using the exact entry format
   at the top of that file (id, date, symptom, root cause, resolution,
   guardrail with substrate and target path, status). Reference the entry id
   in the guardrail's code comment.
5. Run `mise run agent:learnings` — it fails if the entry is malformed or
   the guardrail target does not exist. Fix until it passes.
6. If the learning is universal enough to belong in the constitution
   (applies to every change, not one surface), promote a one-line rule into
   `AGENTS.md` and link the ledger entry. Graduation is rare; the ledger is
   the default home.
7. If the failure mode is already recorded as L-NNN, do not add a duplicate:
   strengthen the existing guardrail instead (procedural → automated if
   possible).

Output contract: ledger entry id, the guardrail substrate and target, and
the passing `mise run agent:learnings` result.
