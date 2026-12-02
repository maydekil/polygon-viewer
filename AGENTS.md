# Polygon Viewer — instruksi wajib untuk Copilot Agent

Bekerja dari root workspace. Baca seluruh `docs/01-project-requirements.md` sampai `docs/06-phase-2-spatial-api.md` sebelum mengubah kode. Bahasa komunikasi Indonesia; kode dan identifier English. Eksekusi pekerjaan, bukan hanya memberikan contoh. Jangan menganggap fitur berhasil tanpa bukti pengujian.

## Urutan dan approval gate
1. Audit `temp_resource/polygon-viewer-v18.html` dan temukan JSON sekitar 150 MB di `temp_resource/`. Jangan ubah sumber. Catat struktur, jumlah record, tipe, duplikasi, zona, state, ukuran, checksum dan fitur HTML aktual di `docs/implementation-status.md`. Jika file tidak tersedia atau format ambigu, berhenti dan laporkan.
2. Implementasikan SQLite dan importer sesuai doc 02; jalankan import dan verifikasi database.
3. Implementasikan backend Go + Gin + Logrus dan GET all dengan gzip sesuai doc 03.
4. Implementasikan React + TypeScript + Vite sesuai doc 04; gunakan API sebagai sumber default.
5. Jalankan acceptance doc 05; perbaiki kegagalan. Tulis README, perintah run, hasil pengujian dan keterbatasan di implementation-status.md.
6. **STOP setelah fase 1.** Jangan implementasikan endpoint atau migrasi fase 2 sebelum user menyatakan eksplisit bahwa fase 1 diterima dan meminta lanjut. Status default `PHASE_1_PENDING_APPROVAL`. Setelah persetujuan, ikuti doc 06 secara bertahap dan pertahankan kompatibilitas fase 1.

## Rules
- Jangan menghapus fitur V18 tanpa persetujuan. Audit source aktual, bukan asumsi dari nama versi. Catat matriks parity dan bug lama yang ditemukan; jangan menyalin bug keamanan.
- Jangan mengubah data WKT, precision, timestamp atau identifier sumber secara diam-diam. Jangan skip record tanpa laporan; default fail atomic.
- Tidak ada Google API key, NGINX, Docker, atau PostgreSQL yang diwajibkan untuk local run. Jangan hardcode secret, path absolut atau token. Jangan mengirim dataset ke pihak luar. Geocoding eksternal hanya atas aksi user, dengan pemberitahuan privasi.
- Gunakan dependency versi stabil kompatibel dengan toolchain lokal, pin go.mod/go.sum dan package-lock.json; jangan upgrade sembarangan. Periksa `go version`, `node -v`, `npm -v`. Jangan menginstal global tanpa izin.
- Jangan commit database, JSON besar, temp_resource, node_modules, build, secrets; sediakan .gitignore. Jangan hapus database lama tanpa persetujuan. Jangan melakukan git push/commit tanpa diminta.
- Semua perubahan harus disertai test. Jika tool/browser tidak tersedia, nyatakan NOT TESTED; jangan mengarang hasil. Catat keputusan, command, error, dan next step. Prioritaskan solusi sederhana yang terukur.
