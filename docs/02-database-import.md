# 02 — SQLite dan importer (fase 1)

Audit JSON dengan streaming decoder Go. Kenali object grouped `{"3_7":[...]}`, array, nested wrapper dan JSON encoded string jika aktual membutuhkannya; jangan membuat parser permissive yang menelan error. Gunakan json.Decoder.UseNumber atau typed int64; effectTm adalah epoch milliseconds (contoh 1723395600000), isChange contoh string "1". Laporkan missing/null/invalid, duplicate dataId/code, group mismatch, state dan znoCode. Tentukan uniqueness berdasarkan audit, bukan asumsi. Jangan memaksa unique code jika data berulang antar level. Jangan mengubah WKT string.

Tabel utama sesuai permintaan (DDL awal, validasi tipe aktual sebelum migrasi):
```sql
CREATE TABLE polygon_all (
 data_id INTEGER NOT NULL,
 code TEXT NOT NULL,
 type INTEGER NOT NULL,
 level INTEGER NOT NULL,
 effect_tm INTEGER NOT NULL,
 is_change TEXT NOT NULL,
 wkt TEXT NOT NULL
);
CREATE INDEX idx_polygon_code ON polygon_all(code);
CREATE INDEX idx_polygon_type_level ON polygon_all(type, level);
CREATE INDEX idx_polygon_data_id ON polygon_all(data_id);
```
SQLite implicit rowid menjadi identity internal. Jika data_id terbukti unik, boleh tambahkan unique index dengan bukti. Karena user menetapkan tujuh kolom tetapi V18 memerlukan znoCode/state, simpan metadata tambahan pada tabel pendamping `polygon_metadata` dengan polygon_rowid INTEGER PRIMARY KEY, zno_code TEXT, state INTEGER, source_group TEXT, source_ordinal INTEGER; relasi logis ke rowid, bukan FK ke implicit rowid (SQLite tidak mendukung FK tersebut). Jangan VACUUM/rebuild yang mengubah rowid tanpa remap; lebih aman gunakan data_id FK jika audit membuktikan unique dan menjadikannya PK. Dokumentasikan pilihan. Jangan kehilangan metadata atau menambah kolom utama tanpa persetujuan. Tambah `dataset_metadata` untuk checksum SHA-256, count, import time, schema version. Jika sumber tidak memiliki zona, derivasi prefix hanya setelah validasi dan dokumentasi.

Importer CLI: `go run ./cmd/importer -input ../temp_resource/polygon-data.json -db ../data/polygon.db` (sesuaikan nama aktual). Stream records, prepared statements, satu transaksi atau staging DB + atomic publish; tidak menampung seluruh JSON sebagai []map. Jika JSON double-encoded, dokumentasikan memory fallback atau streaming decode. Validate WKT ring closure, finite/range, tipe POLYGON/hole/MULTIPOLYGON sesuai audit; jangan auto repair. Bedakan syntax dan topology. Unsupported geometry harus gagal dengan detail record, bukan skip. Batasi log per error dan tampilkan summary, progress bytes/records, elapsed. Jangan log WKT lengkap. Gunakan temporary DB di filesystem sama, rollback jika gagal, close/checkpoint sebelum publish; existing DB tidak ditimpa tanpa explicit replace flag dan backup. Jangan publish saat server menggunakan DB; dokumentasikan stop server. Same checksum boleh no-op setelah verifikasi count. Migrasi schema versioned.

Verifikasi: PRAGMA integrity_check, count per group/type/level/zone, duplicate report, checksum WKT per record atau deterministic streaming digest, sample exact equality termasuk metadata; compare source vs DB counts. Test malformed JSON, duplicate, missing field, invalid WKT, rollback, repeat import. Catat ukuran DB dan waktu aktual.
