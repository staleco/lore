package loretui

import (
	"encoding/json"
	"os"
	"regexp"
	"testing"
)

func TestVersionMatchesPackageManifest(t *testing.T) {
	raw, err := os.ReadFile("package.json")
	if err != nil {
		t.Fatalf("read package.json: %v", err)
	}
	var manifest struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse package.json: %v", err)
	}
	got := Version()
	if got != manifest.Version {
		t.Fatalf("Version() = %q, want %q", got, manifest.Version)
	}
	semver := regexp.MustCompile(`^\d+\.\d+\.\d+$`)
	if !semver.MatchString(got) {
		t.Fatalf("Version() = %q is not X.Y.Z semver", got)
	}
}

func TestParseVersionFallback(t *testing.T) {
	if got := parseVersion([]byte(`not json`)); got != "0.0.0" {
		t.Fatalf("parseVersion(invalid) = %q, want 0.0.0", got)
	}
	if got := parseVersion([]byte(`{"version":"  "}`)); got != "0.0.0" {
		t.Fatalf("parseVersion(empty) = %q, want 0.0.0", got)
	}
	if got := parseVersion([]byte(`{"version":"1.2.3"}`)); got != "1.2.3" {
		t.Fatalf("parseVersion(1.2.3) = %q, want 1.2.3", got)
	}
}
