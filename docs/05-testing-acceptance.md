# 05 — Acceptance dan approval gate

Jalankan dengan dataset aktual lokal, bukan hanya sample. Simpan hasil nyata di docs/implementation-status.md dengan command, environment, pass/fail/not tested, timings, ukuran dan masalah. Jangan menyatakan parity tanpa verifikasi.

Checklist fase 1:
- [ ] Audit HTML/JSON, schema dan metadata; source checksum tidak berubah.
- [ ] SQLite integrity_check ok, source count == DB count == API count == frontend indexed count (jelaskan invalid; default tidak publish jika ada).
- [ ] Exact WKT, metadata, group, timestamp roundtrip; duplicate handling deterministic.
- [ ] Import rollback/repeat, no silent data loss.
- [ ] Go tests/vet/build, gzip negotiated dan identity valid, compressed bytes measured, client cancel.
- [ ] React typecheck/lint/test/build, API default loading, cancel/retry/error, cache/import fallback.
- [ ] Jakarta focus after load; code search outside Jakarta; coordinate inside/outside/boundary/hole; all matches; label inside polygon (HLM-GMB00/STR-GMB01 if present).
- [ ] Address ranking mocked, normalization, no result/error, manual pick, marker, filter, reset, settings 5px, layer radio alignment, sidebar/responsive.
- [ ] Chrome and Safari manual verification if available; basemap 403 does not break polygons. Test with actual 150 MB, measure backend RSS, browser heap if available, load time, viewport render time, search latency; do not invent target achievement. Initial goals code <5ms, PIP <50ms, responsive interaction are targets only; record actual and bottlenecks.
- [ ] README clean setup/run, .gitignore, no secret, no source mutation.

Suggested sample from previous dataset: -6.168,106.864 expected STR-CMP00 if same geometry; -6.175766,106.832613 shared boundary, compare actual geometry; 0,0 outside if dataset Indonesia. Build synthetic hole, concave, duplicate and multipolygon fixtures. Verify with independent geometry reference where practical.

When done, provide user summary with URLs, commands, actual counts, compressed size, tests, known limitations. Set `PHASE_1_PENDING_APPROVAL`. **STOP.** User must explicitly confirm phase 1 and request phase 2. Do not interpret successful automated tests as user approval. If blocked, report blocker and do not move ahead.
