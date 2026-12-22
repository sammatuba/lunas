#!/usr/bin/env bash
# Copies one source capture between .local/raw and the private R2 bucket.
#   archive-capture.sh put <capture>   upload, download back, compare, record
#   archive-capture.sh get <capture>   restore into .local/raw
# apps/web/data/captures.csv records what each archive must hash to.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
RAW="$ROOT/.local/raw"
RECORD="$ROOT/apps/web/data/captures.csv"
BUCKET=lunas-source-captures
action=${1:?put or get}
name=${2:?capture folder name, for example philhealth-accredited-2026-12-22}

work=$(mktemp -d "$ROOT/.local/archive.XXXXXX")
trap 'rm -rf "$work"' EXIT
hash_of() { sha256sum "$1" | cut -d' ' -f1; }
r2() { (cd "$ROOT/apps/mcp" && pnpm exec wrangler r2 object "$@" --remote); }
recorded=$(awk -F, -v name="$name" '$1 == name { print $2 }' "$RECORD")

case "$action" in
  put)
    [[ -z "$recorded" ]] || { echo "$name is already archived"; exit 1; }
    tar --sort=name --owner=0 --group=0 --numeric-owner -C "$RAW" -cf - "$name" | gzip -n -9 >"$work/up"
    r2 put "$BUCKET/raw/$name.tar.gz" --file "$work/up" --content-type application/gzip
    r2 get "$BUCKET/raw/$name.tar.gz" --file "$work/down"
    [[ "$(hash_of "$work/up")" == "$(hash_of "$work/down")" ]] || { echo "the stored copy differs"; exit 1; }
    echo "$name,$(hash_of "$work/up"),$(stat -c %s "$work/up")" >>"$RECORD"
    ;;
  get)
    [[ -n "$recorded" ]] || { echo "$name is not in $RECORD"; exit 1; }
    [[ ! -e "$RAW/$name" ]] || { echo "$RAW/$name already exists"; exit 1; }
    r2 get "$BUCKET/raw/$name.tar.gz" --file "$work/down"
    [[ "$(hash_of "$work/down")" == "$recorded" ]] || { echo "the archive does not match its record"; exit 1; }
    mkdir -p "$RAW"
    tar -xzf "$work/down" -C "$RAW"
    ;;
  *) echo "usage: archive-capture.sh put|get <capture>"; exit 1 ;;
esac
echo "$action $name: verified"
