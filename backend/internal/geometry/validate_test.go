package geometry

import "testing"

func TestValidate(t *testing.T) {
	for _, text := range []string{"POLYGON ((0 0,3 0,3 3,0 0),(1 1,2 1,2 2,1 1))", "POLYGON ((0 0,181 0,3 3,0 0))", "POLYGON ((0 0,3 0,3 3,1 0))", "POINT (0 0)"} {
		if valid := Validate(text) == nil; valid != (text[0:9] == "POLYGON (" && text == "POLYGON ((0 0,3 0,3 3,0 0),(1 1,2 1,2 2,1 1))") {
			t.Fatal(text)
		}
	}
}
