package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/jpeg"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func testRecord(t *testing.T, rev string) *product {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 24, 16)), nil); err != nil {
		t.Fatal(err)
	}
	img := photo{URL: prefix + base64.StdEncoding.EncodeToString(buf.Bytes()), Stamp: "test", Date: time.Now().UTC()}
	return &product{Code: "0001234567890", Revision: rev, Unit: "см", Saved: time.Now().UTC(), Sizes: []string{"12,34", "5", "3"}, Photos: []photo{img, img, img}}
}
func TestReopenAndReplace(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Мои замеры")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	s, err := openStorage(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := testRecord(t, "1")
	code := p.Code
	if err = s.save(p, ""); err != nil {
		t.Fatal(err)
	}
	old, err := s.load(code)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.links("", []change{{Code: code, entry: entry{SKU: "00001", Name: "Крем"}}}); err != nil {
		t.Fatal(err)
	}
	prefs := json.RawMessage(`{"timer":"6","delay":"1,2","unit":"см"}`)
	if _, err = s.api("preferences", request{Preferences: prefs}); err != nil {
		t.Fatal(err)
	}
	s.close()

	s, err = openStorage(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.close()
	data, err := s.api("data", request{})
	if err != nil || !bytes.Equal(data.(map[string]any)["prefs"].(json.RawMessage), prefs) {
		t.Fatal("preferences", err)
	}
	dict, err := s.links("", nil)
	if err != nil || dict.(dictionary).Entries[code].Name != "Крем" {
		t.Fatal("dictionary", err)
	}
	checkOld := func() {
		t.Helper()
		got, err := s.load(code)
		if err != nil || !reflect.DeepEqual(old, got) {
			t.Fatal("original data changed", err)
		}
		dirs, err := os.ReadDir(filepath.Join(dir, "Photos", code))
		if err != nil || len(dirs) != 1 {
			t.Fatal("unexpected directories", err)
		}
	}
	checkOld()
	bad := testRecord(t, "2")
	bad.Photos[1].URL = prefix + "AAAA"
	if s.save(bad, "1") == nil {
		t.Fatal("invalid JPEG accepted")
	}
	checkOld()
	if s.save(testRecord(t, "3"), "stale") == nil {
		t.Fatal("stale revision accepted")
	}
	checkOld()
	edit := testRecord(t, "4")
	now := time.Now().UTC()
	edit.Edited = &now
	edit.Sizes[0] = "17"
	if err = s.save(edit, "1"); err != nil {
		t.Fatal(err)
	}
	got, err := s.load(code)
	if err != nil || got.Generation != old.Generation || !got.Saved.Equal(old.Saved) || got.Sizes[0] != "17" {
		t.Fatal("edit", err)
	}
	if err = s.save(testRecord(t, "5"), "4"); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(filepath.Join(dir, old.dir())); !os.IsNotExist(err) {
		t.Fatal("old files still present")
	}
	if got, err = s.load(code); err != nil || got.Revision != "5" {
		t.Fatal("replace", err)
	}
}
