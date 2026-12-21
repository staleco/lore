package ui

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
)

func TestDecodeDiagnosticJSON(t *testing.T) {
	statusRaw := []byte(`{
		"command": "status",
		"ok": true,
		"binding": "verified",
		"registry": {"id": "atlas", "state": "verified", "mode": "read-only"},
		"probe": {"state": "available", "version": "0.1.0", "mode": "read-only", "tools": 5},
		"agreement": "matching"
	}`)
	got, err := DecodeDiagnosticJSON(statusRaw)
	if err != nil {
		t.Fatalf("decode status JSON: %v", err)
	}
	if !got.OK || got.Command != "status" || got.Registry == nil || got.Registry.ID != "atlas" {
		t.Fatalf("unexpected decoded status: %+v", got)
	}

	doctorRaw := []byte(`{
		"command": "doctor",
		"ok": false,
		"binding": "missing policy",
		"registry": null,
		"probe": {"state": "untested"},
		"agreement": "unknown",
		"totals": {"PASS": 2, "WARN": 0, "FAIL": 1}
	}`)
	docGot, err := DecodeDiagnosticJSON(doctorRaw)
	if err != nil {
		t.Fatalf("decode doctor JSON: %v", err)
	}
	if docGot.OK || docGot.Totals == nil || docGot.Totals.Fail != 1 {
		t.Fatalf("unexpected decoded doctor: %+v", docGot)
	}

	if _, err := DecodeDiagnosticJSON([]byte(`{invalid`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}
	if _, err := DecodeDiagnosticJSON([]byte(`{"command":"other","binding":"verified"}`)); err == nil {
		t.Fatal("expected error for unsupported command")
	}
	oversized := bytes.Repeat([]byte("a"), maxDiagnosticsBytes+1)
	if _, err := DecodeDiagnosticJSON(oversized); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestOverviewViewLoadsAndRendersDiagnosticHealthStrip(t *testing.T) {
	svc := sampleService()
	calls := 0
	loader := func() (DiagnosticSummary, error) {
		calls++
		return DiagnosticSummary{
			Command:   "doctor",
			OK:        true,
			Binding:   "verified\x1b[31m",
			Probe:     DiagnosticProbe{State: "available"},
			Agreement: "matching",
			Totals:    &DiagnosticTotals{Pass: 4, Warn: 0, Fail: 0},
		}, nil
	}

	m := NewModelWithTheme(svc, NewTheme(true, true)).WithDiagnosticsLoader(loader)
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	desc, _ := svc.Describe()
	list, _ := svc.List("", "", 100)
	next, _ = m.Update(loadedMsg{describe: desc, list: list})
	m = next.(Model)

	// Switch to 3 Overview: lazily triggers diagnostics loader once.
	next, cmd := m.Update(tea.KeyPressMsg{Code: '3', Text: "3"})
	m = next.(Model)
	if m.mode != modeOverview {
		t.Fatalf("expected modeOverview, got %v", m.mode)
	}
	if cmd == nil {
		t.Fatal("expected diagnostics load command on first switch to 3 Overview")
	}
	next, _ = m.Update(cmd())
	m = next.(Model)
	if calls != 1 || !m.hasDiagnostics {
		t.Fatalf("expected 1 diagnostic load, calls=%d hasDiagnostics=%v", calls, m.hasDiagnostics)
	}

	view := m.View().Content
	if !strings.Contains(view, "doctor: 4 PASS · 0 WARN · 0 FAIL") {
		t.Fatalf("expected doctor totals pill in overview:\n%s", view)
	}
	if !strings.Contains(view, "probe: available (matching)") {
		t.Fatalf("expected probe agreement pill in overview:\n%s", view)
	}
	if strings.Contains(view, "\x1b[31m") {
		t.Fatal("raw ANSI escape leaked into diagnostics strip")
	}

	// Degraded report renders FAIL state cleanly.
	next, _ = m.Update(diagnosticsLoadedMsg{
		summary: DiagnosticSummary{
			Command: "status",
			OK:      false,
			Binding: "unresolved project",
			Probe:   DiagnosticProbe{State: "untested"},
		},
	})
	m = next.(Model)
	if !strings.Contains(m.View().Content, "health: FAIL") {
		t.Fatalf("expected health: FAIL pill in degraded overview:\n%s", m.View().Content)
	}

	// Non-fatal loader error leaves errMsg untouched.
	m.errMsg = ""
	next, _ = m.Update(diagnosticsLoadedMsg{err: errors.New("cli timeout")})
	m = next.(Model)
	if m.errMsg != "" {
		t.Fatalf("expected diagnostics error to remain non-fatal, got errMsg=%q", m.errMsg)
	}
}

func TestCLIDiagnosticsLoaderEndToEndStatusDoctorAndFail(t *testing.T) {
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot resolve caller path")
	}
	repoRoot := filepath.Clean(filepath.Join(filepath.Dir(file), "..", "..", "..", ".."))
	cliScript := filepath.Join(repoRoot, "src", "cli", "main.ts")

	tmp, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	xdgDir := filepath.Join(tmp, "xdg")
	if err := os.MkdirAll(xdgDir, 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("XDG_CONFIG_HOME", xdgDir)

	projectDir := filepath.Join(tmp, "atlas")
	docsDir := filepath.Join(projectDir, "docs")
	if err := os.MkdirAll(docsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	policyPath := filepath.Join(projectDir, "lore.config.json")
	policy := `{
  "docsRoot": "./docs",
  "allowedExtensions": [".md"],
  "excludedPaths": [],
  "limits": {
    "maxDocBytes": 65536,
    "defaultListLimit": 20,
    "maxListLimit": 100,
    "defaultSearchLimit": 10,
    "maxSearchLimit": 20,
    "defaultMatchesPerFile": 3,
    "maxMatchesPerFile": 5,
    "maxLineSnippetChars": 120
  },
  "adr": { "directory": "decisions", "digits": 4, "bucketSize": null },
  "categories": { "root": "Atlas root docs." },
  "conventions": ["Synthetic test project."]
}`
	if err := os.WriteFile(policyPath, []byte(policy), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(docsDir, "overview.md"), []byte("# Atlas\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	runCLI := func(args ...string) {
		t.Helper()
		cmd := exec.Command("node", append([]string{cliScript}, args...)...)
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("lore %v failed: %v\n%s", args, err, string(out))
		}
	}
	runCLI("init", "--registry-only")
	runCLI("project", "add", "atlas", "--config", policyPath, "--repo", projectDir)

	// 1. status --workspace --json
	wsLoader := NewCLIDiagnosticsLoader("node", cliScript, projectDir, "", "", "")
	if wsLoader == nil {
		t.Fatal("expected non-nil workspace diagnostics loader")
	}
	wsSummary, err := wsLoader()
	if err != nil {
		t.Fatalf("workspace diagnostics failed: %v", err)
	}
	if !wsSummary.OK || wsSummary.Command != "status" || wsSummary.Registry == nil || wsSummary.Registry.ID != "atlas" || wsSummary.Agreement != "matching" {
		t.Fatalf("unexpected workspace summary: %+v", wsSummary)
	}

	// 2. doctor --config --root --json
	docLoader := NewCLIDiagnosticsLoader("node", cliScript, "", "atlas", policyPath, docsDir)
	if docLoader == nil {
		t.Fatal("expected non-nil doctor diagnostics loader")
	}
	docSummary, err := docLoader()
	if err != nil {
		t.Fatalf("doctor diagnostics failed: %v", err)
	}
	if !docSummary.OK || docSummary.Command != "doctor" || docSummary.Totals == nil || docSummary.Totals.Pass == 0 || docSummary.Totals.Fail != 0 {
		t.Fatalf("unexpected doctor summary: %+v", docSummary)
	}

	// 3. Exit-1 failed check (missing policy) still decodes sanitized ok=false JSON report.
	missingPolicy := filepath.Join(tmp, "missing", "lore.config.json")
	failLoader := NewCLIDiagnosticsLoader("node", cliScript, "", "", missingPolicy, "")
	failSummary, err := failLoader()
	if err != nil {
		t.Fatalf("expected failed doctor JSON to decode cleanly, got err=%v", err)
	}
	if failSummary.OK || failSummary.Totals == nil || failSummary.Totals.Fail == 0 {
		t.Fatalf("expected ok=false with Fail>0, got %+v", failSummary)
	}
}
