#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
RECEIPTS="$ROOT/.local/verification"
mkdir -p "$RECEIPTS"
cd "$ROOT"

PORT=3003
LUNAS_GATE_RUN_ID="lunas-verify-$$-$(date +%s)"
export LUNAS_GATE_RUN_ID

# L-031 preflight: browser stages need an idle box.
load1=$(cut -d' ' -f1 /proc/loadavg)
cores=$(nproc)
tmp_used=$(df -P /tmp | awk 'NR==2 {gsub("%",""); print $5}')
if awk "BEGIN {exit !($load1 > $cores)}"; then
  echo "WARNING (L-031): 1-min load $load1 > $cores cores — browser stages may fail environmentally; prefer an idle box." >&2
fi
if [ -n "$tmp_used" ] && [ "$tmp_used" -ge 80 ]; then
  echo "WARNING (L-031): /tmp at ${tmp_used}% — free space before trusting a red browser stage." >&2
fi

# L-025: positively identify our static server before killing anything on PORT.
port_listeners() { ss -tlnp 2>/dev/null | grep -E "[:.]${PORT}\b" || true; }
listener_pids() { port_listeners | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u || true; }
is_our_server() {
  local pid=$1
  [ -r "/proc/$pid/cmdline" ] || return 1
  tr '\0' ' ' < "/proc/$pid/cmdline" | grep -q "static-server.mjs out ${PORT}"
}

reap_or_refuse() {
  local pid cmd refused=0
  if port_listeners | grep -vq 'pid='; then
    echo "REFUSED: port ${PORT} has a listener whose owner cannot be identified:" >&2
    port_listeners | grep -v 'pid=' >&2
    refused=1
  fi
  for pid in $(listener_pids); do
    if is_our_server "$pid"; then
      echo "[verify] reaping stale Lunas static server (pid ${pid})"
      kill -9 "$pid" 2>/dev/null || true
    else
      cmd=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || echo '<cmdline unreadable>')
      echo "REFUSED: port ${PORT} is held by pid ${pid}, not this repo's static server:" >&2
      echo "  pid ${pid}: ${cmd}" >&2
      refused=1
    fi
  done
  if [[ "$refused" == "1" ]]; then
    echo "The verify runner never kills what it cannot positively identify (L-025). Free port ${PORT} and re-run." >&2
    exit 1
  fi
}

WEB_SERVER_PID=""
sweep_orphans() {
  local pids
  pids=$(pgrep -f -- "--lunas-gate-run=${LUNAS_GATE_RUN_ID}" 2>/dev/null || true)
  if [[ -n "$pids" ]]; then
    echo "[verify] sweeping orphan browser(s) of run ${LUNAS_GATE_RUN_ID}: $(echo "$pids" | tr '\n' ' ')"
    for pid in $pids; do kill -9 "$pid" 2>/dev/null || true; done
  fi
}

cleanup() {
  if [[ -n "$WEB_SERVER_PID" ]] && kill -0 "$WEB_SERVER_PID" 2>/dev/null; then
    kill "$WEB_SERVER_PID" 2>/dev/null || true
    wait "$WEB_SERVER_PID" 2>/dev/null || true
  fi
  local pid
  for pid in $(listener_pids); do
    if is_our_server "$pid"; then kill -9 "$pid" 2>/dev/null || true; fi
  done
  sweep_orphans
  if [[ -n "$(port_listeners)" ]]; then
    echo "note: port ${PORT} still held after cleanup by:" >&2
    port_listeners >&2
    echo "(not killed — cannot positively identify; see L-025)" >&2
  fi
}

reap_or_refuse
trap cleanup EXIT

export NEXT_PUBLIC_SERVER_URL="http://localhost:${PORT}"
timeout -k 30 900 pnpm --filter @lunas/web build

reap_or_refuse
(cd apps/web && exec node scripts/static-server.mjs out 3003) >"$RECEIPTS/web-server.log" 2>&1 &
WEB_SERVER_PID=$!
for attempt in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:3003/ >/dev/null; then
    break
  fi
  if ! kill -0 "$WEB_SERVER_PID" 2>/dev/null; then
    cat "$RECEIPTS/web-server.log" >&2
    exit 1
  fi
  if [[ "$attempt" == 60 ]]; then
    echo 'Lunas static server did not become ready' >&2
    exit 1
  fi
  sleep 1
done

curl --fail --silent --show-error \
  --header 'Range: bytes=0-16383' \
  --output "$RECEIPTS/basemap-range.bin" \
  http://127.0.0.1:3003/basemap/basemap.pmtiles

PLAYWRIGHT_SKIP_WEBSERVER=1 timeout -k 30 600 pnpm --filter @lunas/web e2e
LHCI_SKIP_SERVER=1 timeout -k 30 900 pnpm --filter @lunas/web perf:audit

cleanup
if [[ -n "$(port_listeners)" ]]; then
  echo "CLEANUP FAILED: port ${PORT} still has listeners after cleanup:" >&2
  port_listeners >&2
  exit 1
fi
if [[ -n "$(pgrep -f -- "--lunas-gate-run=${LUNAS_GATE_RUN_ID}" 2>/dev/null || true)" ]]; then
  echo "CLEANUP FAILED: orphan browsers remain for run ${LUNAS_GATE_RUN_ID}" >&2
  exit 1
fi
node -e "require('node:fs').writeFileSync('$RECEIPTS/verify.json', JSON.stringify({ schemaVersion: 1, verifiedAt: new Date().toISOString(), status: 'passed' }) + '\n')"
echo "[verify] cleanup verified: 0 listeners on ${PORT}, 0 orphan browsers (${LUNAS_GATE_RUN_ID})"
