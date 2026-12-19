#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

APP_SLUG="${PERF_APP_SLUG:-web}"
PORT="${PERF_PORT:-3003}"
read -ra ROUTES <<EOF
${PERF_ROUTES:-/ /about}
EOF

REPORTS_DIR="$ROOT/.local/lhci/$APP_SLUG"
mkdir -p "$REPORTS_DIR"
URL_ARGS=()
for route in "${ROUTES[@]}"; do
  URL_ARGS+=(--url="http://127.0.0.1:${PORT}${route}")
done

CHROME_PATH="${CHROME_PATH:-$(ls "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1 || true)}"
export CHROME_PATH
if [[ -z "${CHROME_PATH}" ]]; then
  echo "No Chromium found for Lighthouse; set CHROME_PATH" >&2
  exit 1
fi

SERVER_PID=""
if [[ "${LHCI_SKIP_SERVER:-0}" != "1" ]]; then
  (cd "apps/${APP_SLUG}" && pnpm start) >/tmp/perf-audit-server.log 2>&1 &
  SERVER_PID=$!
  for attempt in $(seq 1 60); do
    curl --fail --silent "http://127.0.0.1:${PORT}/" >/dev/null 2>&1 && break
    [[ "$attempt" == 60 ]] && { echo 'Server did not become ready' >&2; exit 1; }
    sleep 1
  done
fi

cleanup() {
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
  [[ -n "${CHROME_PROFILE_DIR:-}" ]] && rm -rf "$CHROME_PROFILE_DIR"
}
trap cleanup EXIT

CHROME_PROFILE_DIR="$(mktemp -d)"
GATE_RUN_FLAG="${LUNAS_GATE_RUN_ID:+--lunas-gate-run=${LUNAS_GATE_RUN_ID}}"
pnpm exec lhci collect \
  --out="$REPORTS_DIR" \
  --numberOfRuns=3 \
  "${URL_ARGS[@]}" \
  --chromeFlags="--headless=new --no-sandbox --disable-dev-shm-usage --user-data-dir=$CHROME_PROFILE_DIR ${GATE_RUN_FLAG}"

# L-027: assert BEFORE moving reports out of ./.lighthouseci.
pnpm exec lhci assert \
  --assertions.categories:accessibility="error,minScore=0.95" \
  --assertions.categories:best-practices="error,minScore=0.95" \
  --assertions.categories:seo="error,minScore=0.95"

if compgen -G "$ROOT/.lighthouseci/lhr-*.json" > /dev/null; then
  # L-033: evaluate budgets against the current run dir only.
  RUN_DIR="$REPORTS_DIR/runs/$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "$RUN_DIR"
  mv "$ROOT/.lighthouseci"/lhr-*.json "$RUN_DIR"/
  cp "$RUN_DIR"/lhr-*.json "$REPORTS_DIR"/
fi
rm -rf "$ROOT/.lighthouseci"

if [[ -z "${RUN_DIR:-}" ]]; then
  echo 'perf-audit: no fresh Lighthouse reports staged — refusing to evaluate budgets against a stale pool (L-033)' >&2
  exit 1
fi
pnpm exec tsx scripts/performance/check-budgets.ts "$RUN_DIR" "$ROOT/apps/${APP_SLUG}/performance-budgets.json"

# L-030: clean WSL chrome-launcher profile leaks.
rm -rf ./C:* apps/*/C:* 2>/dev/null || true
find . -maxdepth 1 -type d -name '*wsl.localhost*' -exec rm -rf {} + 2>/dev/null || true
