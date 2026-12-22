#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

pnpm install --frozen-lockfile
uv sync --project packages/data-foundation --frozen
pnpm exec biome check --formatter-enabled=true --linter-enabled=false --assist-enabled=true .
pnpm exec oxlint --type-aware --type-check --deny-warnings .
pnpm -r --if-present typecheck
uv run --project packages/data-foundation ruff check packages/data-foundation
uv run --project packages/data-foundation ruff format --check packages/data-foundation
uv run --project packages/data-foundation pytest -q packages/data-foundation/tests
uv run --project packages/data-foundation pytest -q apps/web/scripts/philhealth
pnpm -r --if-present test:unit
pnpm --filter @lunas/web test:int
node ./scripts/agent-doctor.mjs
node ./scripts/check-learnings.mjs
uv run --project packages/data-foundation data-foundation verify --config apps/web/data/build.yml --allow-missing-artifacts
