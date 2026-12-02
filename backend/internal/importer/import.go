package importer

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"polygonviewer/internal/domain"
	"polygonviewer/internal/geometry"
	"polygonviewer/internal/repository"
	"polygonviewer/migrations"
	"time"
)

func record(raw json.RawMessage) (domain.Polygon, error) {
	var result domain.Polygon
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return result, err
	}
	if len(fields) != 9 {
		return result, errors.New("expected nine fields")
	}
	for _, name := range []string{"dataId", "code", "type", "level", "effectTm", "isChange", "wkt", "znoCode", "state"} {
		value, ok := fields[name]
		if !ok || bytes.Equal(value, []byte("null")) {
			return result, fmt.Errorf("missing/null %s", name)
		}
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		return result, err
	}
	if _, err := time.Parse(time.DateOnly, result.EffectTm); err != nil {
		return result, errors.New("invalid date")
	}
	if result.Code == "" || result.ZnoCode == "" {
		return result, errors.New("empty identifier")
	}
	return result, geometry.Validate(result.WKT)
}

func populate(db *sql.DB, source io.Reader, log io.Writer) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec(migrations.Initial); err != nil {
		return err
	}
	insert, err := tx.Prepare(`INSERT INTO polygon_all VALUES (?,?,?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer insert.Close()
	meta, err := tx.Prepare(`INSERT INTO polygon_metadata VALUES (?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer meta.Close()
	lookup, err := tx.Prepare(repository.Select + ` WHERE p.data_id=?`)
	if err != nil {
		return err
	}
	defer lookup.Close()
	checksum, digest := sha256.New(), sha256.New()
	decoder := json.NewDecoder(io.TeeReader(source, checksum))
	encoder := json.NewEncoder(digest)
	seen := map[string]bool{}
	count := 0
	expect := func(want json.Delim) error {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		if token != want {
			return fmt.Errorf("expected %s at byte %d", string(want), decoder.InputOffset())
		}
		return nil
	}
	if err := expect('{'); err != nil {
		return err
	}
	for decoder.More() {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		group, ok := token.(string)
		if !ok || seen[group] {
			return errors.New("invalid/duplicate group")
		}
		seen[group] = true
		if err := expect('['); err != nil {
			return err
		}
		ordinal := int64(0)
		for decoder.More() {
			var raw json.RawMessage
			if err := decoder.Decode(&raw); err != nil {
				return err
			}
			item, err := record(raw)
			if err != nil {
				return fmt.Errorf("%s[%d]: %w", group, ordinal, err)
			}
			if group != fmt.Sprintf("%d_%d", item.Type, item.Level) {
				return fmt.Errorf("group mismatch at %s[%d]", group, ordinal)
			}
			if _, err = insert.Exec(item.DataID, item.Code, item.Type, item.Level, item.EffectTm, item.IsChange, item.WKT); err != nil {
				return fmt.Errorf("%s[%d] dataId %d: %w", group, ordinal, item.DataID, err)
			}
			if _, err = meta.Exec(item.DataID, item.ZnoCode, item.State, group, ordinal); err != nil {
				return err
			}
			storedGroup, storedOrdinal, stored, err := repository.Scan(lookup.QueryRow(item.DataID))
			if err != nil {
				return err
			}
			if storedGroup != group || storedOrdinal != ordinal || stored != item {
				return fmt.Errorf("roundtrip mismatch at %s[%d]", group, ordinal)
			}
			if err = encoder.Encode([]any{group, ordinal, stored}); err != nil {
				return err
			}
			ordinal++
			count++
			if count%1000 == 0 {
				fmt.Fprintf(log, "records=%d bytes=%d\n", count, decoder.InputOffset())
			}
		}
		if ordinal == 0 {
			return fmt.Errorf("empty source group %q not representable", group)
		}
		if err := expect(']'); err != nil {
			return err
		}
	}
	if err := expect('}'); err != nil {
		return err
	}
	if _, err := decoder.Token(); err != io.EOF {
		return errors.New("trailing JSON")
	}
	if _, err = tx.Exec("INSERT INTO dataset_metadata VALUES(?,?,?,?,?)", fmt.Sprintf("%x", checksum.Sum(nil)), count, time.Now().UTC().Format(time.RFC3339), 1, fmt.Sprintf("%x", digest.Sum(nil))); err != nil {
		return err
	}
	return tx.Commit()
}

func verify(db *sql.DB) (string, int, error) {
	var check, sha string
	var count int
	if err := db.QueryRow("PRAGMA integrity_check").Scan(&check); err != nil {
		return "", 0, err
	}
	if check != "ok" {
		return "", 0, errors.New("integrity check failed")
	}
	err := db.QueryRow(`SELECT checksum,count FROM dataset_metadata WHERE count=(SELECT count(*) FROM polygon_all) AND count=(SELECT count(*) FROM polygon_metadata) AND schema_version=1`).Scan(&sha, &count)
	return sha, count, err
}

func Run(input, path string, replace bool, log io.Writer) error {
	start := time.Now()
	source, err := os.Open(input)
	if err != nil {
		return err
	}
	defer source.Close()
	dir := filepath.Dir(path)
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	lock, err := repository.Lock(path, true)
	if err != nil {
		return err
	}
	defer lock.Close()
	exists := false
	if _, err = os.Stat(path); err == nil {
		exists = true
		old, err := repository.Open(path, true)
		if err != nil {
			return err
		}
		sha, _, verifyErr := verify(old)
		old.Close()
		hash := sha256.New()
		if _, err = io.Copy(hash, source); err != nil {
			return err
		}
		if verifyErr == nil && sha == fmt.Sprintf("%x", hash.Sum(nil)) {
			fmt.Fprintln(log, "unchanged: checksum and counts verified")
			return nil
		}
		if !replace {
			return errors.New("existing DB differs or is invalid; stop server and pass -replace for backup")
		}
		if _, err = source.Seek(0, 0); err != nil {
			return err
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	stage, err := os.CreateTemp(dir, ".polygon-stage-*")
	if err != nil {
		return err
	}
	name := stage.Name()
	stage.Close()
	defer os.Remove(name)
	db, err := repository.Open(name, false)
	if err != nil {
		return err
	}
	defer db.Close()
	if err = populate(db, source, log); err != nil {
		return err
	}
	if err = repository.Ready(context.Background(), db); err != nil {
		return err
	}
	sha, count, err := verify(db)
	if err != nil {
		return err
	}
	if err = db.Close(); err != nil {
		return err
	}
	if exists {
		backup := fmt.Sprintf("%s.%d.bak", path, time.Now().UnixNano())
		if err = os.Link(path, backup); err != nil {
			return err
		}
		fmt.Fprintln(log, "backup:", backup)
	}
	if err = os.Rename(name, path); err != nil {
		return err
	}
	fmt.Fprintf(log, "published records=%d checksum=%s elapsed=%v\n", count, sha, time.Since(start))
	return nil
}
