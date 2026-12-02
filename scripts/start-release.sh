#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

default_db=../data/polygon.db
if [[ ! -f $default_db && -f ../../data/polygon.db ]]; then default_db=../../data/polygon.db; fi
if [[ -f ./app.env ]]; then
  source ./app.env
fi
export PORT="${PORT:-8080}"
export DB_PATH="${DB_PATH:-$default_db}"
export LOG_LEVEL="${LOG_LEVEL:-info}"
export MAX_EXPORTS="${MAX_EXPORTS:-2}"

if [[ ! -r "$DB_PATH" || ! -f "$DB_PATH" ]]; then
  printf 'Database tidak ditemukan atau tidak dapat dibaca: %s (direktori kerja: %s)\n' "$DB_PATH" "$PWD" >&2
  exit 1
fi
printf 'Menjalankan Polygon Viewer di http://127.0.0.1:%s/ (Ctrl-C untuk berhenti)\n' "$PORT"
exec ./polygon-viewer