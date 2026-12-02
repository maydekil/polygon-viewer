#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$(pwd -P)
run="$root/.dev"
umask 077
mkdir -p "$run"
mkdir "$run/starting" 2>/dev/null || { echo 'Startup lain sedang berjalan.' >&2; exit 1; }
cleanup() {
  result=$?
  if (( result != 0 )) && [[ ${launching:-0} == 1 ]]; then bash "$root/stop.sh" || :; fi
  rmdir "$run/starting"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -e "$run/backend.pid" || -e "$run/frontend.pid" ]]; then
  echo 'Sesi dev sudah tercatat. Jalankan ./stop.sh sebelum memulai ulang.' >&2
  exit 1
fi
export PORT=${PORT:-8080}
frontend_port=${FRONTEND_PORT:-5173}
for port in "$PORT" "$frontend_port"; do
  [[ $port =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || { echo "Port tidak valid: $port" >&2; exit 1; }
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port sedang dipakai. Hentikan sesi lama atau tentukan PORT dan FRONTEND_PORT lain." >&2
    exit 1
  fi
done
[[ $PORT != "$frontend_port" ]] || { echo 'Port backend dan frontend harus berbeda.' >&2; exit 1; }
export API_ORIGIN="http://127.0.0.1:$PORT"
frontend_url="http://127.0.0.1:$frontend_port"
cd "$root/backend"
[[ -f ${DB_PATH:-../data/polygon.db} ]] || { echo 'Database belum tersedia. Jalankan importer sesuai README.' >&2; exit 1; }
go build -o "$run/polygon-server" ./cmd/server
vite="$root/frontend/node_modules/vite/bin/vite.js"
[[ -f $vite ]] || npm --prefix "$root/frontend" ci

launch() {
  local name=$1 url=$2 pid attempt stamp
  shift 2
  nohup "$@" </dev/null >"$run/$name.log" 2>&1 &
  pid=$!
  stamp=$(LC_ALL=C ps -p "$pid" -o lstart=) || { cat "$run/$name.log" >&2; return 1; }
  printf '%s\n%s\n' "$pid" "$stamp" >"$run/$name.pid"
  for ((attempt=0; attempt<100; attempt++)); do
    kill -0 "$pid" 2>/dev/null || break
    if curl --noproxy '*' -fsS --max-time 1 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 0.1
  done
  echo "$name gagal siap: $url" >&2
  tail -n 15 "$run/$name.log" >&2
  return 1
}

launching=1
launch backend "$API_ORIGIN/readyz" "$run/polygon-server"
cd "$root/frontend"
launch frontend "$frontend_url/" node "$vite" --host 127.0.0.1 --port "$frontend_port" --strictPort
printf 'Frontend: %s/\nBackend:  %s/readyz\nLog: .dev/{backend,frontend}.log\nHentikan dengan ./stop.sh\n' "$frontend_url" "$API_ORIGIN"