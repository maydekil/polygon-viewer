# Polygon Viewer

Atlas polygon lokal: SQLite, Go/Gin dan React/Leaflet. Fase 1 memuat seluruh dataset lewat API. Fokus awal Jakarta adalah viewport, bukan filter. Tidak memerlukan Google API key, NGINX, Docker atau PostgreSQL.

## Menjalankan dari root

Gunakan Go 1.25+ dan Node 22.12+ dengan npm (diuji pada macOS arm64, Go 1.26.2 dan Node 24.22.1). Masukkan sumber read-only di `temp_resource/polygon-data.json`. Instalasi pertama memerlukan akses registry dependency; data tetap lokal.

Setelah database diimpor, dari root cukup jalankan `./start.sh` untuk memulai backend dan Vite di latar belakang. Buka <http://127.0.0.1:5173/>. Jalankan `./stop.sh` untuk menghentikan keduanya. Log tersedia di `.dev/backend.log` dan `.dev/frontend.log`. Skrip tidak menimpa database atau menghentikan proses lain. Jika port sedang dipakai, hentikan sesi manual sebelumnya atau gunakan misalnya `PORT=8081 FRONTEND_PORT=5174 ./start.sh`; proxy Vite otomatis mengikuti port backend. Untuk cara manual atau import pertama:

```sh
go -C backend run ./cmd/importer -input ../temp_resource/polygon-data.json -db ../data/polygon.db
go -C backend run ./cmd/server
```

Di terminal kedua:

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Buka <http://127.0.0.1:5173/>. Kesiapan database: <http://127.0.0.1:8080/readyz>. Hentikan proses dengan Ctrl-C. Dari subfolder `backend`, gunakan `go run ./cmd/importer` dan `go run ./cmd/server`; dari `frontend`, gunakan `npm ci` lalu `npm run dev`. Semua path flag importer relatif terhadap direktori kerja proses.

## Build satu port

Dari root workspace, jalankan `./build.sh` dengan Bash, Go dan npm. Frontend dibangun sekali lalu disematkan ke delapan binary. Pilih folder di `dist` sesuai mesin tujuan:

| OS | Folder rilis | Launcher |
|---|---|---|
| Windows | `windows-386` (x86 32-bit), `windows-amd64` (Intel/AMD 64-bit) | `start.cmd` |
| macOS | `darwin-amd64` (Intel), `darwin-arm64` (Apple Silicon) | `./start.sh` |
| Linux | `linux-386`, `linux-amd64` (Intel/AMD x86-64), `linux-armv7` (ARM 32-bit), `linux-arm64` (AArch64) | `./start.sh` |

Contoh: `./dist/darwin-arm64/start.sh`. Buka <http://127.0.0.1:8080/>. Halaman web, aset, worker dan API dilayani satu proses tanpa instalasi Go, Node/npm atau SQLite terpisah. Pada mesin build macOS/Linux yang termasuk target, `./dist/start.sh` tetap tersedia.

Database tidak disalin ke paket. Path DB relatif dihitung dari folder launcher. Default: cari `../data/polygon.db` lalu `../../data/polygon.db`. Jika paket dipindah, sediakan database hasil importer dan atur `DB_PATH` bila lokasinya berbeda. Default lain: `PORT=8080`, `LOG_LEVEL=info`, `MAX_EXPORTS=2`. Contoh: `PORT=8081 DB_PATH="/lokasi/database/saya.db" ./dist/linux-amd64/start.sh`.

Untuk pengaturan tetap, di folder target salin `app.env.example` menjadi `app.env` (macOS/Linux), atau `app.env.cmd.example` menjadi `app.env.cmd` (Windows). Edit nilai di dalamnya. Build ulang hanya memperbarui contoh; gunakan konfigurasi shell tepercaya. Hentikan aplikasi dengan Ctrl-C. Launcher root `./start.sh` tetap khusus development dengan hot reload; jika sudah memakai port 8080, gunakan port lain untuk bundle.

## Data dan API

- Hentikan server sebelum import ulang. Checksum dan count sama: no-op. Dataset berbeda: importer menolak kecuali `-replace`; backup bertimestamp dibuat di sebelah DB sebelum penggantian atomik. Jangan edit DB saat dilayani. Lock menggunakan flock (macOS/Linux).
- Schema 1: tujuh kolom utama; `data_id` adalah integer primary key berdasarkan audit. Metadata pendamping memiliki FK eksplisit, zona, state, grup dan ordinal. `effectTm` dikembalikan sebagai tanggal string tanpa konversi timezone; `isChange` adalah integer JSON. WKT disimpan persis. Pemeriksaan ring/rentang/sintaks bukan sertifikasi validitas topologi.
- `GET /api/v1/polygons` mengembalikan objek legacy grouped JSON, tanpa filter/pagination. `GET /healthz` menunjukkan liveness; `GET /readyz` memeriksa DB/schema. Server hanya bind loopback, DB read-only. Tidak ada auth/TLS: jangan expose ke jaringan.
- `PORT` (8080), `DB_PATH` (`../data/polygon.db`), `LOG_LEVEL` (`info`), `MAX_EXPORTS` (2) untuk backend; `API_ORIGIN` untuk target proxy Vite. Ekspor serentak melebihi limit menerima `429` dan `Retry-After`. Log menghitung byte body pada writer HTTP (setelah encoding, bukan header/framing).
- Worker memuat, mendekode, memvalidasi dan mengindeks sebelum mengganti dataset aktif. Membatalkan berarti menghentikan worker pending, termasuk saat parse sinkron. `generation` memisahkan dataset; `requestId` menolak respons pencarian/viewport lama. Ring presisi penuh ada pada worker; UI menerima geometri untuk layer baru di viewport, maks. 2500 termasuk pilihan. Label dibatasi 180 per viewport ditambah pilihan. Waktu pencarian adalah waktu worker, bukan waktu animasi peta.
- Panel **Data API** menyimpan respons `/api/v1/polygons` yang sudah tervalidasi di Cache Storage browser, terpisah per origin. Saat dibuka kembali, viewer membangun indeks dari cache tanpa permintaan polygon baru. Cache berakhir tepat **00:00:01 hari berikutnya menurut waktu lokal browser**, bukan setelah 24 jam. Akses pertama setelah batas itu mengambil ulang API dan mengganti cache setelah validasi berhasil. Tidak ada timer yang mengunduh data pada tab yang sedang terbuka. **Muat ulang API** melewati cache; **Batalkan pemuatan** mempertahankan dataset aktif. Jika penyimpanan tidak tersedia atau kuota habis, API tetap berfungsi tanpa cache. Untuk mengganti data sumber, gunakan importer SQLite di backend.
- OSM tetap default V18. CARTO Street, Esri Satellite dan tanpa peta dasar tersedia; ikuti syarat provider untuk penggunaan di luar demo lokal. Tile yang ditolak tidak memicu penggantian provider. Permintaan tile mengungkap area viewport pada provider. Geocoding hanya pada submit, dengan peringatan privasi, cache sesi, jeda minimal 1,2 detik dan timeout 12 detik. Pilih provider sendiri; jangan gunakan alamat rahasia. Skor kandidat adalah heuristik, bukan probabilitas.

## Verifikasi

```sh
go -C backend test ./...
go -C backend vet ./...
go -C backend build ./...
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run e2e
```

Untuk E2E, jalankan kedua server pada port default, gunakan database sumber audit dan Chrome lokal. Tes label aktual menggunakan CLI `sqlite3`. Dari subfolder, hilangkan `-C backend` atau `--prefix frontend` sesuai lokasinya. Safari native perlu izin *Allow remote automation* untuk WebDriver; izin sistem tidak diubah oleh aplikasi.

Uji gzip tanpa menulis dataset ke disk (`zsh`: `set -o pipefail`):

```sh
curl -fsS -H 'Accept-Encoding: gzip' -w '%{stderr}bytes=%{size_download} ttfb=%{time_starttransfer} total=%{time_total}\n' http://127.0.0.1:8080/api/v1/polygons | gzip -t
```

Lihat [hasil audit dan acceptance](docs/implementation-status.md). Status `PHASE_1_PENDING_APPROVAL`; persetujuan kontrak tipe data bukan persetujuan memulai fase 2.