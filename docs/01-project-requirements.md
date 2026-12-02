# 01 — Requirements dan arsitektur

Tujuan: migrasi standalone Polygon Viewer V18 menjadi aplikasi full-stack yang dapat dijalankan lokal tanpa NGINX, menggunakan dataset sekitar 15.000 polygon / 150 MB (angka perkiraan, ukur aktual). Referensi utama adalah HTML V18 dan JSON aktual dalam temp_resource. HTML contoh yang telah ditinjau menggunakan Leaflet Canvas, bounding box tree, worker, label interior, pencarian kode/koordinat/alamat, cache file dan sidebar; audit ulang file workspace.

Struktur target:
```
AGENTS.md
README.md
docs/
temp_resource/             # read-only inputs, ignored
backend/
  cmd/server/main.go
  cmd/importer/main.go
  internal/{config,domain,repository,service,httpapi,geometry,importer}/
  migrations/
  go.mod
frontend/
  src/{components,features,workers,services,types}/
  package.json
  vite.config.ts
data/polygon.db
```
Backend memakai Go, Gin, Logrus, database/sql dengan driver SQLite pure Go (modernc.org/sqlite sebagai default untuk menghindari CGO; verifikasi dukungan RTree sebelum fase 2). Frontend React + TypeScript + Vite + Leaflet. Gunakan React-Leaflet jika kompatibel atau wrapper Leaflet imperatif dengan lifecycle yang benar. Tidak perlu ORM. Port dev default backend 8080, frontend 5173; konfigurasi env, Vite proxy `/api` ke backend. Production build dapat dilayani static server/Gin same origin, bukan kewajiban fase 1. Semua command harus didokumentasikan dari root dan dari subfolder.

Kontrak data: field DB snake_case, response legacy camelCase dan grouping berdasarkan type_level, termasuk znoCode dan state bila ada. Jangan menganggap zona selalu prefix code atau state selalu 1. Preserve source grouping atau buktikan ekuivalensi. Fase 1 tidak memfilter state tanpa keputusan user. WKT longitude latitude, CRS diasumsikan WGS84 hanya setelah audit range dan sumber; jangan menukar sumbu. Tidak ada perubahan precision.

Acceptance: fungsi V18 tetap tersedia, dataset aktual berasal dari API, auto focus Jakarta setelah siap, gzip terverifikasi, import dapat diulang tanpa duplikasi, tidak ada silent truncation. Fase 2 hanya setelah approval eksplisit.
