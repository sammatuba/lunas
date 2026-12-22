#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

mise install
pnpm install --frozen-lockfile
if [[ -f packages/data-foundation/pyproject.toml ]]; then
  uv sync --project packages/data-foundation --frozen
fi
node apps/web/scripts/fetch-basemap.mjs
