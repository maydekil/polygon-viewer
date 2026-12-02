#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
run="$(pwd -P)/.dev"
result=0
for name in frontend backend; do
  file="$run/$name.pid"
  [[ -f $file ]] || continue
  { IFS= read -r pid && IFS= read -r stamp; } <"$file" || { echo "Catatan $name rusak; tidak mengirim sinyal." >&2; result=1; continue; }
  [[ $pid =~ ^[1-9][0-9]*$ && -n $stamp ]] || { echo "Catatan $name tidak valid." >&2; result=1; continue; }
  same_process() { [[ $(LC_ALL=C ps -p "$pid" -o lstart= 2>/dev/null) == "$stamp" ]]; }
  if same_process; then
    kill -TERM "$pid" 2>/dev/null || :
    for ((attempt=0; attempt<320; attempt++)); do
      same_process || break
      sleep 0.1
    done
    if same_process; then echo "$name belum berhenti (PID $pid); catatan dipertahankan." >&2; result=1; continue; fi
  fi
  rm -f "$file"
  echo "$name berhenti."
done
exit "$result"