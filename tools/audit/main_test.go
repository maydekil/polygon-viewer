package main

import (
	"strings"
	"testing"
)

func TestAudit(t *testing.T) {
	report, err := audit(strings.NewReader(`{"3_7":[{"type":3,"level":7,"effectTm":"2024-08-12","wkt":"POLYGON((100 0,101 1,101 0,100 0))"}]}`))
	if err != nil || report["records"] != 1 || report["effectFormats"].(counts)["date-only"] != 1 || report["openRings"] != 0 {
		t.Fatal(report, err)
	}
	for _, source := range []string{`{"3_7":[`, `{} []`, `{"a":[],"a":[]}`} {
		if _, err := audit(strings.NewReader(source)); err == nil {
			t.Fatal(source)
		}
	}
}
