PRAGMA user_version=1;
CREATE TABLE polygon_all(data_id INTEGER PRIMARY KEY, code TEXT NOT NULL, type INTEGER NOT NULL, level INTEGER NOT NULL, effect_tm TEXT NOT NULL, is_change INTEGER NOT NULL, wkt TEXT NOT NULL) STRICT;
CREATE INDEX idx_polygon_code ON polygon_all(code);
CREATE INDEX idx_polygon_type_level ON polygon_all(type,level);
CREATE TABLE polygon_metadata(data_id INTEGER PRIMARY KEY REFERENCES polygon_all(data_id), zno_code TEXT NOT NULL,state INTEGER NOT NULL,source_group TEXT NOT NULL,source_ordinal INTEGER NOT NULL, UNIQUE(source_group,source_ordinal)) STRICT;
CREATE TABLE dataset_metadata(checksum TEXT NOT NULL,count INTEGER NOT NULL,imported_at TEXT NOT NULL,schema_version INTEGER NOT NULL,record_digest TEXT NOT NULL) STRICT;