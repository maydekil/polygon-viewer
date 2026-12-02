#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$(pwd -P)

npm --prefix frontend ci --include=dev --no-audit --no-fund
npm --prefix frontend run build -- --outDir "$root/backend/cmd/server/dist" --emptyOutDir
mkdir -p dist
host="$(go env GOHOSTOS)/$(go env GOHOSTARCH)"
for target in windows/386 windows/amd64 darwin/amd64 darwin/arm64 linux/386 linux/amd64 linux/arm linux/arm64; do
  os=${target%/*}
  arch=${target#*/}
  folder=${target/\//-}
  if [[ $target == linux/arm ]]; then folder=linux-armv7; fi
  out="$root/dist/$folder"
  mkdir -p "$out"
  binary=polygon-viewer
  if [[ $os == windows ]]; then binary+=.exe; fi
  printf 'Build %s -> dist/%s/%s\n' "$target" "$folder" "$binary"
  CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" GOARM=7 go -C backend build -trimpath -tags webapp \
    -ldflags '-X polygonviewer/internal/config.defaultDatabase=data/polygon.db' \
    -o "$out/$binary" ./cmd/server
  if [[ $os == windows ]]; then
    install -m 644 scripts/start-release.cmd "$out/start.cmd"
    install -m 644 scripts/app.env.cmd.example "$out/app.env.cmd.example"
  else
    install -m 755 scripts/start-release.sh "$out/start.sh"
    install -m 644 scripts/app.env.example "$out/app.env.example"
  fi
  if [[ $target == "$host" && $os != windows ]]; then
    install -m 755 "$out/$binary" "$root/dist/polygon-viewer"
    install -m 755 scripts/start-release.sh dist/start.sh
    install -m 644 scripts/app.env.example dist/app.env.example
  fi
done
printf 'Build selesai. Pilih folder platform di dist, lalu jalankan start.sh atau start.cmd.\n'