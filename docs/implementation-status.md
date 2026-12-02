# Status implementasi

`PHASE_1_PENDING_APPROVAL`. Implementasi fase 1 dan acceptance otomatis selesai. Kontrak tipe sumber disetujui sebelum import; persetujuan fase 1 belum diberikan. Fase 2 terkunci. Tidak ada RTree, endpoint spasial, atau migrasi fase 2.

### Perubahan setelah acceptance otomatis

Cache harian untuk respons GET all (bukan cache file impor): worker menyimpan body dan waktu kedaluwarsa sebagai satu entri Cache Storage setelah validasi. Startup memakai cache hingga 00:00:01 hari kalender berikutnya di zona browser; setelah itu akses berikutnya mengambil API. Tombol muat ulang selalu memanggil API. Pada browser dengan Web Locks, tab yang terbuka bersamaan memeriksa ulang cache setelah mendapat lock. Tidak ada endpoint/version check fase 2.

Atas permintaan pengguna, sekarang API adalah satu-satunya sumber polygon di frontend. Pemilih file, drag/drop, parser JSON/TXT lokal, dan cache file IndexedDB dihapus. Importer SQLite backend tetap tersedia. Dua tes Chrome khusus alur API lulus: batal/coba lagi, tidak ada kontrol file/cache, serta dataset lama tetap dapat dicari setelah respons JSON parsial. Matriks V18 dan angka pengujian fase 1 di bawah adalah catatan historis sebelum perubahan ini. Gate fase 2 tidak berubah.

## Audit lokal

Lingkungan: macOS arm64, Go 1.26.2, Node v24.22.1, npm 11.19.1. Input dibaca lokal tanpa upload. Perintah dari root:

```sh
wc -c temp_resource/*
shasum -a 256 temp_resource/*
go test tools/audit/main.go tools/audit/main_test.go
go run tools/audit/main.go < temp_resource/polygon-data.json
```

| Sumber | Byte | SHA-256 |
|---|---:|---|
| polygon-data.json | 137668709 | 757d72be1412a9c9b008c9ab4f66b7a355b5f5f720a313562e0f29510f1e8cea |
| polygon-viewer-v18.html | 129243 | 12a05635fc838e0a3a28ba0808e8fb49e1bfcc6ff1d11ffdcb434fca298c7d12 |

Audit: **PASS**, satu objek JSON (bukan wrapper/string) dengan satu array `3_7`, 11.724 record. Kesembilan field berikut hadir dan tidak null pada semua record, tidak ada field lain. String: `code`, `effectTm`, `wkt`, `znoCode`. JSON number: `dataId`, `isChange`, `level`, `state`, `type`. Seluruh type/level = 3/7, state = 1. Tidak ada mismatch grup, tidak ada duplikat identifier atau kode persis. Semua zona eksplisit dan cocok dengan prefix kode; tetap gunakan `znoCode` sumber.

Jumlah per zona:

```text
AMB 122  BDG 388  BGL 192  BJM 260  BNA 431  BPP 122  BTM 33   CRB 216
DPS 98   GTO 108  HLM 280  JMB 286  JMR 186  JOG 289  KDI 262  KDS 121
KPG 326  KRW 143  LMG 89   LPG 350  MAD 136  MDN 788  MKS 1155 MLG 115
MND 201  MTR 197  PAL 220  PDG 322  PGP 93   PKB 434  PLB 556  PLK 276
PTK 325  PWK 141  SBY 404  SKB 73   SMG 210  SMR 46   SOL 181  SRG 231
STR 470  TAR 67   TDN 21   TF3 284  TGL 68   TPG 64   TSM 226  TTE 118
```

11.724 WKT dengan tipe `POLYGON`. Rentang X [95.010807, 141.0194], Y [-11.009503, 5.907227] konsisten dengan longitude/latitude Indonesia, bukan bukti datum. Pemindaian pasangan koordinat dan ring tidak menemukan koordinat invalid, ring terbuka atau ring kurang dari empat titik. Ini bukan validasi grammar WKT lengkap atau uji topologi.

## Konflik kontrak

Seluruh `effectTm` persis `"2024-08-12"`, bukan instant. Sumber tidak menentukan jam maupun zona waktu. Contoh dokumen 02/03 memakai epoch milidetik serta `isChange` string, sedangkan record pertama aktual memakai `isChange: 1`. Memilih tengah malam UTC atau WIB menghasilkan dua instant berbeda dari tanggal yang sama. Angka contoh bukan bukti zona waktu dataset. Mengandalkan coercion SQLite dapat pula menyembunyikan perubahan tipe.

Keputusan pengguna: pertahankan tujuh kolom, gunakan `effect_tm TEXT` dan `is_change INTEGER` (validasi integer saat import), lalu keluarkan tipe JSON sumber. Epoch tidak diturunkan. `data_id INTEGER PRIMARY KEY` stabil dan unik, metadata memiliki FK eksplisit, bukan FK ke implicit rowid.

## Matriks fitur

Inventaris berikut berasal dari inspeksi statis HTML aktual. Bukti migrasi per alur ada di tabel verifikasi; bukan klaim bahwa setiap kontrol telah diperiksa manual.

| Area | Perilaku V18 yang harus dipertahankan / diperiksa |
|---|---|
| Peta | Leaflet Canvas; OSM, CARTO Street, Esri Satellite; filter zona dan fit; popup kode, zona, ID, level, tipe via textContent. |
| Render | Pohon bounding box, viewport diperluas, pembaruan layer incremental, detail tergantung zoom, label interior tersimpan; zoom >=15 atau pilihan aktif; cap 2500 dan peringatan, metrik jumlah/waktu. |
| Tampilan | Sidebar bisa disembunyikan, resize peta, tab Kode/Koordinat/Alamat; slider bobot, opasitas garis/isi, ukuran label, reset, toggle isi/label. |
| Kode | Exact case-insensitive, saran substring maks. 50, Enter/tombol, flyToBounds, melepas filter zona yang tidak cocok. Map kode lama hanya menyimpan record pertama untuk kode berulang. |
| Koordinat | Validasi rentang, uji ring asli dengan boundary termasuk dan interior hole tidak termasuk, semua kecocokan, pilihan fokus, pin 48x60, pesan di luar, clear. |
| Alamat | Submit eksplisit, variasi normalisasi, Nominatim lalu Photon, cache per provider/query, jeda 1200 ms, timeout 12 detik, pilihan kandidat/presisi, pilih titik manual. Skor pada query asli: jalan 50, area 30, nomor 15, kode pos 5; normalisasi bobot yang tersedia, urut menurun. Bukan probabilitas. Jangan salin peralihan otomatis saat provider memblokir. |
| Data | Startup contoh embedded; import JSON/TXT, drop, worker, progres dan ringkasan invalid, cache file IndexedDB restore/hapus. Migrasi harus memakai API default dan menolak data parsial. |

Risiko lama: pilihan yang ditambahkan setelah slice dapat menghasilkan 2501 layer; kode duplikat tidak bisa dibedakan; parser WKT hanya menerima POLYGON; hasil import dengan record invalid masih dapat menggantikan dataset lama. Jangan anggap perilaku ini sebagai target parity.

## Verifikasi

| Pemeriksaan | Hasil pada 1 Desember 2026 |
|---|---|
| Audit Go | PASS: tanggal tanpa zona, ring tertutup, group berulang, input parsial, trailing JSON. |
| Import aktual | PASS: 11.724 source = DB = API = frontend indexed. 48 zona, state 1, group 3_7. Waktu 10,869 s; DB 145.952.768 byte; `PRAGMA integrity_check` = `ok`. Import kedua no-op. |
| Roundtrip | PASS: importer membandingkan setiap field hasil query, group dan ordinal dengan record sumber dalam transaksi. Objek hasil decode GET identity juga dibandingkan dengan **seluruh** JSON sumber (`assert.deepStrictEqual`), termasuk urutan dalam group, metadata, tanggal dan WKT. |
| Import negatif | PASS: JSON rusak, metadata hilang, dataId berulang, ring tidak tertutup ditolak tanpa mengganti DB; duplicate code dengan ID berbeda diterima; backup dan server lock diuji. |
| Go | PASS: `go test ./...`, `go vet ./...`, `go build ./...` dari backend. HTTP test: empty `{}`, identity, gzip, q=0, WKT persis, DB error, concurrency 429, cancel saat body parsial, slot/handle dilepas. |
| Frontend | PASS: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` (6), `npm run build`. Hole interior/boundary, multipolygon, concave, multiple matches, duplicate code, cap/selection, skor/normalisasi/cache/error provider, grouped/wrapped/encoded file. Label aktual HLM-GMB00/STR-GMB01 di dalam ring menurut winding independen. |
| Chrome otomatis | PASS: `npm run e2e` (4). StrictMode: satu download; fokus pusat Jakarta, 403 tile, fokus SBY-KTP00; -6.168,106.864 menemukan STR-CMP00; shared boundary -6.175766,106.832613 memiliki beberapa hasil termasuk HLM-GMB00; 0,0 di luar. Cancel/retry, import lokal, JSON parsial mempertahankan dataset lama, cache restore/delete, alamat mock, manual pick, slider 5px/reset, filter dan panel pada viewport 390px. |
| Manual | **NOT TESTED**: pemeriksaan visual manusia Chrome/Safari, kebijakan/ketersediaan provider live. SafariDriver native dicoba; gagal membuat sesi karena *Allow remote automation* nonaktif. Tidak mengubah izin sistem. |

### Pengukuran aktual

| Jalur | Byte | TTFB | Total |
|---|---:|---:|---:|
| API identity | 137.680.433 | 0,001697 s | 0,530400 s |
| API gzip level 5 (`gzip -t` PASS) | 38.032.881 | 0,002710 s | 3,631197 s |

Server terisolasi, satu ekspor gzip selesai, `/usr/bin/time -l` pada executable server hingga SIGTERM: maximum resident set size **32.063.488 byte**. Satu run Chrome desktop 1280x850: fetch + parse + index **7.446 ms**, viewport Jakarta **737 layer**, waktu pembaruan layer JS **60,0 ms** (tidak termasuk paint berikutnya). PIP worker **0,10 ms**; lookup kode tercatat **0,00 ms** setelah pembulatan, bukan latensi nol. CDP `Runtime.getHeapUsage`: main-thread used heap **59.484.364 byte** setelah pencarian. Bukan peak heap, tidak termasuk worker. Pembacaan penuh, parse JSON dan konstruksi indeks masih berbiaya pada startup; tidak ada klaim FPS/p95 atau hasil untuk perangkat lain.

### Reproduksi dan koreksi

Sidebar pencarian menggunakan label tab dan input `Unit Zone`, serta daftar `Unit Zone yang cocok`. `cd frontend && npx playwright test actual.spec.ts` lulus pada Chrome dengan dataset aktual.

Tombol X **Bersihkan pencarian** mengembalikan kamera ke batas DKI Jakarta dengan padding yang sama seperti saat pertama dibuka. Filter zona tidak diubah. Tes Chrome `cd frontend && npx playwright test actual.spec.ts` lulus: setelah mencari `SBY-KTP00`, klik X mengosongkan input dan mengembalikan pusat peta ke pusat awal.

Optimasi refresh interaktif: worker menyimpan metadata dan ring Float64 hasil parsing WKT di IndexedDB setelah dataset siap. Hanya versi yang cocok dengan cache API aktif dan belum kedaluwarsa yang dipakai. Indeks pencarian dibentuk kembali dari metadata. Saat IndexedDB kosong atau tidak tersedia, worker memakai jalur parsing sebelumnya. Pengukuran `e2e/refresh.spec.ts` pada binary produksi macOS arm64, Chrome, tile eksternal diblokir, 11.724 polygon: tiga refresh sebelum perubahan mencapai polygon interaktif pada 4012/3882/3867 ms; sesudahnya 394/414/425 ms. Pratinjau PNG selesai didekode pada 67/67/53 ms sebelum dan 61/69/52 ms sesudah. Satu GET dataset per sesi termasuk pemuatan awal. Angka ini bukan benchmark lintas perangkat.

Refresh peta: Cache Storage menyimpan satu PNG transparan dari canvas polygon terakhir beserta pusat, zoom dan batas geografis. Snapshot hanya digunakan jika cocok dengan versi cache API yang belum kedaluwarsa. Tile eksternal, label DOM dan popup tidak disalin; pencarian/klik menunggu indeks worker. Jika browser tidak menyediakan cache, pemuatan biasa tetap berlaku. Pengujian Chrome `cd frontend && npx playwright test actual.spec.ts` pada 11.724 polygon lulus: worker ditahan saat refresh, PNG memiliki piksel tidak transparan, pusat tetap pada hasil pencarian di luar Jakarta, lalu pratinjau diganti tanpa GET API tambahan. Run awal di dev sempat terganggu reload Vite; run stabil lulus. Enam tes unit frontend, `tsc --noEmit`, dan `./build.sh` delapan target lulus. Belum ada benchmark latensi tampilan snapshot lintas perangkat.

Rilis multiplatform: `./build.sh` sukses membangun frontend satu kali dan delapan paket dengan `CGO_ENABLED=0`. `file dist/*/polygon-viewer*` mengonfirmasi Windows PE x86/x86-64, macOS Mach-O x86-64/arm64 dan Linux ELF statis x86/x86-64/ARMv7/AArch64. Data tetap eksternal. Lock shared/exclusive memakai `flock` di macOS/Linux dan `LockFileEx` di Windows. `go -C backend test ./...` lulus pada macOS arm64. Launcher paket darwin-arm64 dari `/` dengan `PORT=18084` membaca DB aktual: `GET /readyz` mengembalikan `ready` dan `GET /` mengembalikan judul Polygon Viewer. Runtime Windows, Linux dan macOS Intel **NOT TESTED**; kompilasi dan format binary terverifikasi. Status tetap `PHASE_1_PENDING_APPROVAL`.

Perintah setup/run/test dari root dan subfolder: [README](../README.md). `sqlite3 data/polygon.db 'pragma integrity_check; select * from dataset_metadata;'` untuk bukti integritas/count. `curl -fsS -H 'Accept-Encoding: identity' http://127.0.0.1:8080/api/v1/polygons | node -e 'const fs=require("node:fs");require("node:assert/strict").deepStrictEqual(JSON.parse(fs.readFileSync(0)),JSON.parse(fs.readFileSync("temp_resource/polygon-data.json")))'` dari root untuk roundtrip API. Uji negatif berjalan pada DB sementara; tidak mengganti DB aktual.

Temuan saat pengujian: startup dingin Vite awalnya memicu beberapa download; prebundle dependensi worker memperbaikinya. Nama aksesibel slider/zona diperbaiki setelah tes seluler. Tes ranking diselaraskan dengan normalisasi aktual V18. Fixture pembatalan dipisah menjadi dua statement SQLite agar binding benar. Build tes label membutuhkan deklarasi tipe Node lokal. Semua gate otomatis di atas lulus setelah perbaikan. Tidak ada commit/push. Berikutnya: review pengguna atas fase 1; fase 2 hanya jika diterima **dan** diminta eksplisit.