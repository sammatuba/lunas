#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

mise install
pnpm install --frozen-lockfile
if [[ -f packages/data-foundation/pyproject.toml ]]; then
  uv sync --project packages/data-foundation --frozen
fi

TIPPECANOE_VERSION=2.79.0
TIPPECANOE_PREFIX="$ROOT/.local/tools/tippecanoe"
TIPPECANOE_BIN="$TIPPECANOE_PREFIX/bin/tippecanoe"

matches_tippecanoe() {
  "$1" --version 2>&1 | grep -Fq "$TIPPECANOE_VERSION"
}

if [[ -x "$TIPPECANOE_BIN" ]] && matches_tippecanoe "$TIPPECANOE_BIN"; then
  exit 0
fi
if command -v tippecanoe >/dev/null 2>&1 && matches_tippecanoe "$(command -v tippecanoe)"; then
  exit 0
fi

case "$(uname -s)" in
  Linux|Darwin) ;;
  *)
    echo "Tippecanoe $TIPPECANOE_VERSION requires a preinstalled matching binary on this platform" >&2
    exit 1
    ;;
esac

SOURCE_DIR="$ROOT/.local/tools/src/tippecanoe-$TIPPECANOE_VERSION"
ARCHIVE="$ROOT/.local/tools/src/tippecanoe-$TIPPECANOE_VERSION.tar.gz"
mkdir -p "$SOURCE_DIR" "$TIPPECANOE_PREFIX"
if [[ ! -f "$ARCHIVE" ]]; then
  curl --fail --location --retry 3 \
    "https://github.com/felt/tippecanoe/archive/refs/tags/$TIPPECANOE_VERSION.tar.gz" \
    --output "$ARCHIVE"
fi
rm -rf "$SOURCE_DIR"
mkdir -p "$SOURCE_DIR"
tar -xzf "$ARCHIVE" --strip-components=1 -C "$SOURCE_DIR"
make -C "$SOURCE_DIR" -j"$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)"
make -C "$SOURCE_DIR" PREFIX="$TIPPECANOE_PREFIX" install
matches_tippecanoe "$TIPPECANOE_BIN"
