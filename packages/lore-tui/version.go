package loretui

import (
	_ "embed"
	"encoding/json"
	"strings"
)

//go:embed package.json
var manifestJSON []byte

var resolvedVersion = parseVersion(manifestJSON)

type packageManifest struct {
	Version string `json:"version"`
}

func parseVersion(raw []byte) string {
	var manifest packageManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return "0.0.0"
	}
	v := strings.TrimSpace(manifest.Version)
	if v == "" {
		return "0.0.0"
	}
	return v
}

// Version returns the synced package.json semver for @staleco/lore-tui.
func Version() string {
	return resolvedVersion
}
