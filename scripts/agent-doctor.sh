#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
node ./scripts/agent-doctor.mjs
# Use the mise-pinned opencode binary with an isolated XDG_DATA_HOME so a
# newer global opencode install on PATH never breaks the pinned probes.
OPENCODE_BIN="$(mise which opencode 2>/dev/null || command -v opencode)"
export XDG_DATA_HOME="$ROOT/.local/opencode-doctor"
mkdir -p "$XDG_DATA_HOME"
"$OPENCODE_BIN" debug config >/dev/null
"$OPENCODE_BIN" debug skill >/dev/null
