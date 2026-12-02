package httpapi

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"polygonviewer/internal/domain"
	"polygonviewer/internal/repository"
	"polygonviewer/internal/service"
	"polygonviewer/migrations"
	"strings"
	"testing"
	"time"

	"github.com/sirupsen/logrus"
)

type heldWriter struct {
	*httptest.ResponseRecorder
	started chan struct{}
	release chan struct{}
}

func (writer *heldWriter) Write(body []byte) (int, error) {
	select {
	case <-writer.started:
	default:
		close(writer.started)
	}
	<-writer.release
	return writer.ResponseRecorder.Write(body)
}

func TestActiveExportCancellation(t *testing.T) {
	db, err := repository.Open(filepath.Join(t.TempDir(), "db"), false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(migrations.Initial); err != nil {
		t.Fatal(err)
	}
	for id := 1; id <= 4; id++ {
		if _, err = db.Exec(`INSERT INTO polygon_all VALUES (?,'X',3,7,'2024-08-12',1,?)`, id, strings.Repeat("x", 70000)); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(`INSERT INTO polygon_metadata VALUES (?,'ZZ',1,'3_7',?)`, id, id); err != nil {
			t.Fatal(err)
		}
	}
	router := New(db, logrus.New(), 1)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	writer := &heldWriter{httptest.NewRecorder(), make(chan struct{}), make(chan struct{})}
	done := make(chan any, 1)
	go func() {
		defer func() { done <- recover() }()
		router.ServeHTTP(writer, httptest.NewRequest("GET", "/api/v1/polygons", nil).WithContext(ctx))
	}()
	select {
	case <-writer.started:
	case <-time.After(5 * time.Second):
		close(writer.release)
		t.Fatal("export never started")
	}
	out := httptest.NewRecorder()
	router.ServeHTTP(out, httptest.NewRequest("GET", "/api/v1/polygons", nil))
	cancel()
	close(writer.release)
	if out.Code != 429 {
		t.Fatal(out.Code)
	}
	select {
	case recovered := <-done:
		if recovered != http.ErrAbortHandler {
			t.Fatal("partial stream not aborted", recovered)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("cancelled export stuck")
	}
	if json.Valid(writer.Body.Bytes()) || db.Stats().InUse != 0 {
		t.Fatal("partial stream or leaked rows")
	}
	again := httptest.NewRecorder()
	router.ServeHTTP(again, httptest.NewRequest("GET", "/api/v1/polygons", nil))
	if again.Code != 200 || !json.Valid(again.Body.Bytes()) {
		t.Fatal("slot not released")
	}
}
func TestExport(t *testing.T) {
	db, err := repository.Open(filepath.Join(t.TempDir(), "db"), false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(migrations.Initial); err != nil {
		t.Fatal(err)
	}
	router := New(db, logrus.New(), 1)
	request := func(encoding string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/api/v1/polygons", nil)
		req.Header.Set("Accept-Encoding", encoding)
		out := httptest.NewRecorder()
		router.ServeHTTP(out, req)
		return out
	}
	if out := request(""); out.Body.String() != "{}" {
		t.Fatal(out.Body)
	}
	wkt := "POLYGON((0 0,1 0,1 1,0 0))"
	if _, err = db.Exec(`INSERT INTO polygon_all VALUES (1,'A',3,7,'2024-08-12',1,?); INSERT INTO polygon_metadata VALUES(1,'Z',0,'3_7',0)`, wkt); err != nil {
		t.Fatal(err)
	}
	for _, encoding := range []string{"", "gzip;q=0, *;q=1", "gzip"} {
		out := request(encoding)
		body := out.Body.Bytes()
		if out.Code != 200 || out.Header().Get("Vary") != "Accept-Encoding" {
			t.Fatal(out.Code, out.Header())
		}
		if encoding == "gzip" {
			if out.Header().Get("Content-Encoding") != "gzip" {
				t.Fatal(out.Header())
			}
			reader, err := gzip.NewReader(bytes.NewReader(body))
			if err != nil {
				t.Fatal(err)
			}
			body, err = io.ReadAll(reader)
			if err != nil {
				t.Fatal(err)
			}
			reader.Close()
		} else if out.Header().Get("Content-Encoding") != "" {
			t.Fatal(out.Header())
		}
		var groups map[string][]domain.Polygon
		if err = json.Unmarshal(body, &groups); err != nil || len(groups["3_7"]) != 1 || groups["3_7"][0].WKT != wkt {
			t.Fatal(string(body), err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if service.Export(ctx, db, io.Discard) == nil || db.Stats().InUse != 0 {
		t.Fatal("cancel/leaked handle")
	}
	busy := New(db, logrus.New(), 0)
	out := httptest.NewRecorder()
	busy.ServeHTTP(out, httptest.NewRequest("GET", "/api/v1/polygons", nil))
	if out.Code != 429 || out.Header().Get("Retry-After") == "" {
		t.Fatal(out.Code)
	}
	db.Close()
	if out := request(""); out.Code != 503 || !json.Valid(out.Body.Bytes()) {
		t.Fatal(out.Code, out.Body)
	}
}
