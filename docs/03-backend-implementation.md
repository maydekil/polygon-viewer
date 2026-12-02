# 03 — Backend Go Gin + Logrus (fase 1)

Gunakan dependency gin-gonic/gin, sirupsen/logrus, gin-contrib/gzip, modernc.org/sqlite. Struktur config/domain/repository/service/httpapi; inject DB/logger, context cancellation, graceful shutdown, read-only serving database, bounded connections, timeouts yang realistis untuk 150 MB. Logrus structured logs request_id, method, path, status, duration, bytes (jelaskan compressed/uncompressed), error; recovery middleware; jangan log token, WKT, full address. Local bind 127.0.0.1 default, konfigurasi env PORT/DB_PATH/LOG_LEVEL. CORS hanya origin dev yang diizinkan jika perlu; Vite proxy lebih disukai.

## API wajib
`GET /api/v1/polygons` — 200 application/json, format legacy:
```json
{"3_7":[{"dataId":559,"code":"HLM-GMB00","type":3,"level":7,"effectTm":1723395600000,"isChange":"1","wkt":"POLYGON ((...))","znoCode":"HLM","state":1}]}
```
Contoh WKT di atas placeholder, bukan data valid. Preserve group dan metadata aktual. Tidak ada pagination default, tidak ada truncation. Stable ordering berdasarkan group dan source ordinal atau deterministic identity. SQL parameterized. Stream JSON object per group dengan json.Encoder per row dan separator yang valid; query ordered, rows.Close/Err, context cancellation; hindari gin.JSON atas 150 MB slice. Preflight DB/query sebelum mengirim header; jika error setelah stream dimulai, abort connection/response dan log, jangan menambahkan JSON error ke body yang sudah parsial. Frontend wajib menolak JSON parsial. Alternatif snapshot JSON immutable yang dibuat importer dan diverifikasi checksum boleh dipertimbangkan jika streaming grouping terlalu rumit, tetapi SQLite tetap source of truth; dokumentasikan.

Gzip middleware pada route all: negotiate Accept-Encoding, `Content-Encoding: gzip`, `Vary: Accept-Encoding`, tidak double compress, tidak gzip bila client tidak menerima. Default compression level 5 atau library default; benchmark. Jangan set Content-Length raw untuk compressed stream. Jangan flush tiap row; buffer wajar. HTTP response streaming tidak berarti browser sudah bisa parse JSON bertahap. Batasi concurrent full exports (configurable, default 2) dengan 429/503 dan Retry-After, jangan antre tanpa batas. `GET /healthz` liveness, `GET /readyz` DB/schema readiness. Error JSON `{error:{code,message,requestId}}` sebelum body dimulai. No auth untuk localhost demo; jangan expose ke network tanpa auth/TLS.

Test httptest: all shape/count/exact WKT, empty dataset, gzip raw decode, identity response, q=0 negotiation, cancellation, DB error, concurrency, no leaked handles. Contoh manual:
```
curl -sS -D headers.txt -H 'Accept-Encoding: gzip' http://127.0.0.1:8080/api/v1/polygons -o polygons.json.gz
gzip -t polygons.json.gz
gzip -dc polygons.json.gz > polygons-response.json
curl --compressed -sS http://127.0.0.1:8080/api/v1/polygons -o polygons-decoded.json
```
Jangan menyamakan ukuran Content-Length dengan decoded size. Ukur time-to-first-byte, total duration, compressed/uncompressed bytes, backend peak RSS. Dokumentasikan perintah go test ./..., go vet ./..., go run ./cmd/server. Fase 2 endpoints belum boleh dibuat.
