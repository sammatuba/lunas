---
name: project-intent
description: Turn a product brief into a reviewed, immutable implementation intent with acceptance criteria and challenged assumptions.
---

# Project intent

Use when a new product or load-bearing capability is proposed.

1. Read the brief, `AGENTS.md`, `docs/STACK.md`, `docs/COMPOSITION.md`, and relevant ADRs.
2. Extract users, outcomes, exclusions, privacy constraints, data authority, reusable seams, and runtime constraints.
3. Challenge each assumption that creates hidden coupling, unverifiable claims, unsafe data collection, premature infrastructure, or a second convention.
4. Resolve facts from repository sources first; use primary-source research for current external facts.
5. Write an intent from `docs/templates/INTENT.md`. Make scope immutable for the implementation cycle: changes require an explicit amendment and renewed acceptance review.
6. Define behavioral acceptance criteria with observable inputs, outputs, failure states, and proof commands or surfaces.
7. Reject an intent that contains placeholders, unnamed authorities, unbounded data collection, or compilation-only verification for behavioral work.

Output the intent path, challenged assumptions and resolutions, remaining blockers, and exact acceptance evidence.
