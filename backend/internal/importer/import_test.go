package importer

import (
	"io"
	"os"
	"path/filepath"
	"polygonviewer/internal/repository"
	"strings"
	"testing"
)

func TestAtomic(t *testing.T) {
	dir := t.TempDir()
	source, path := filepath.Join(dir, "input"), filepath.Join(dir, "db")
	row := `{"dataId":1,"code":"X","type":3,"level":7,"effectTm":"2024-08-12","isChange":1,"wkt":"POLYGON((0 0,1 0,1 1,0 0))","znoCode":"ZZ","state":0}`
	write := func(text string) {
		t.Helper()
		if err := os.WriteFile(source, []byte(text), 0600); err != nil {
			t.Fatal(err)
		}
	}
	group := func(items string) string { return `{"3_7":[` + items + `]}` }
	write(group(row))
	for range 2 {
		if err := Run(source, path, false, io.Discard); err != nil {
			t.Fatal(err)
		}
	}
	original, _ := os.ReadFile(path)
	for _, bad := range []string{group(row + "," + row), group(strings.Replace(row, "1 1,0 0", "1 1,1 0", 1)), group(strings.Replace(row, `"state":0`, `"bad":0`, 1)), group(row) + "["} {
		write(bad)
		if err := Run(source, path, true, io.Discard); err == nil {
			t.Fatal("accepted invalid data")
		}
		after, _ := os.ReadFile(path)
		if string(after) != string(original) {
			t.Fatal("published invalid import")
		}
	}
	write(group(row + "," + strings.Replace(row, `"dataId":1`, `"dataId":2`, 1)))
	if err := Run(source, path, true, io.Discard); err != nil {
		t.Fatal(err)
	}
	backups, _ := filepath.Glob(path + ".*.bak")
	if len(backups) != 1 {
		t.Fatal(backups)
	}
	lock, err := repository.Lock(path, false)
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Close()
	if Run(source, path, true, io.Discard) == nil {
		t.Fatal("ignored server lock")
	}
}
