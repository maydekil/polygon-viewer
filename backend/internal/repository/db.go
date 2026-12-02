package repository

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"polygonviewer/internal/domain"

	_ "modernc.org/sqlite"
)

const Select = `SELECT m.source_group,m.source_ordinal,p.data_id,p.code,p.type,p.level,p.effect_tm,p.is_change,p.wkt,m.zno_code,m.state FROM polygon_metadata m JOIN polygon_all p USING(data_id)`
const Ordered = Select + ` ORDER BY m.source_group,m.source_ordinal`

func Scan(row interface{ Scan(...any) error }) (string, int64, domain.Polygon, error) {
	var group string
	var ordinal int64
	var record domain.Polygon
	err := row.Scan(&group, &ordinal, &record.DataID, &record.Code, &record.Type, &record.Level, &record.EffectTm, &record.IsChange, &record.WKT, &record.ZnoCode, &record.State)
	return group, ordinal, record, err
}

func Open(path string, readonly bool) (*sql.DB, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	uriPath := filepath.ToSlash(absolute)
	if filepath.VolumeName(absolute) != "" && uriPath[0] != '/' {
		uriPath = "/" + uriPath
	}
	location := url.URL{Scheme: "file", Path: uriPath}
	query := location.Query()
	if readonly {
		query.Set("mode", "ro")
	}
	query.Set("_pragma", "foreign_keys(1)")
	location.RawQuery = query.Encode()
	db, err := sql.Open("sqlite", location.String())
	if err == nil {
		db.SetMaxOpenConns(4)
	}
	return db, err
}

func Lock(path string, write bool) (*os.File, error) {
	handle, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = lockFile(handle, write); err != nil {
		handle.Close()
		return nil, fmt.Errorf("database in use: %w", err)
	}
	return handle, nil
}

func Ready(ctx context.Context, db *sql.DB) error {
	var version int
	if err := db.QueryRowContext(ctx, "PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version != 1 {
		return fmt.Errorf("unsupported schema %d", version)
	}
	return db.QueryRowContext(ctx, "SELECT schema_version FROM dataset_metadata WHERE schema_version=1").Scan(&version)
}
