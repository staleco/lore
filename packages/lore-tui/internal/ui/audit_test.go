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

func TestDecodeAuditJSON(t *testing.T) {
	raw := []byte(`{
		"ok": false,
		"totalDocs": 3,
		"findings": [
			{"severity": "error", "code": "broken-link", "path": "guides/intro.md", "line": 4, "target": "missing.md", "message": "Broken link."}
		],
		"truncated": false,
		"totals": {"errors": 1, "warnings": 0}
	}`)
	got, err := DecodeAuditJSON(raw)
	if err != nil {
		t.Fatalf("decode audit JSON: %v", err)
	}
	if got.OK || got.TotalDocs != 3 || got.Totals.Errors != 1 || len(got.Findings) != 1 {
		t.Fatalf("unexpected decoded audit: %+v", got)
	}

	if _, err := DecodeAuditJSON([]byte(`{invalid`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}
	if _, err := DecodeAuditJSON([]byte(`{}`)); err == nil {
		t.Fatal("expected error for empty object")
	}
	if _, err := DecodeAuditJSON(bytes.Repeat([]byte("a"), maxAuditBytes+1)); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestOverviewViewAuditStripToggleAndJumpToDoc(t *testing.T) {
	svc := richTableService()
	calls := 0
	loader := func() (AuditSummary, error) {
		calls++
		return AuditSummary{
			OK:        false,
			TotalDocs: 3,
			Findings: []AuditFinding{
				{
					Severity: "error",
					Code:     "broken-link",
					Path:     "guides/quickstart.md",
					Line:     2,
					Message:  "Broken link\x1b[31m",
				},
			},
			Totals: AuditTotals{Errors: 1, Warnings: 2},
		}, nil
	}

	m := NewModelWithTheme(svc, NewTheme(true, true)).WithAuditLoader(loader)
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	desc, _ := svc.Describe()
	list, _ := svc.List("", "", 100)
	next, _ = m.Update(loadedMsg{describe: desc, list: list})
	m = next.(Model)

	// Switch to 3 Overview: lazily triggers audit loader.
	next, cmd := m.Update(tea.KeyPressMsg{Code: '3', Text: "3"})
	m = next.(Model)
	if cmd == nil {
		t.Fatal("expected audit load command on first switch to 3 Overview")
	}
	next, _ = m.Update(cmd())
	m = next.(Model)
	if calls != 1 || !m.auditUI.hasAudit {
		t.Fatalf("expected 1 audit load, calls=%d hasAudit=%v", calls, m.auditUI.hasAudit)
	}

	view := m.View().Content
	if !strings.Contains(view, "audit: 1 err · 2 warn") {
		t.Fatalf("expected audit pill in overview:\n%s", view)
	}

	// Toggle findings table with d.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'd', Text: "d"})
	m = next.(Model)
	if !m.auditUI.showFindings {
		t.Fatal("expected d to toggle findings table on")
	}
	findingsView := m.View().Content
	if !strings.Contains(findingsView, "broken-link") || !strings.Contains(findingsView, "guides/quickstart.md:2") {
		t.Fatalf("expected finding row in overview:\n%s", findingsView)
	}
	if strings.Contains(findingsView, "\x1b[31m") {
		t.Fatal("raw ANSI escape leaked into audit table")
	}

	// Pressing Enter on finding jumps to 1 Docs reader for that document.
	next, readCmd := m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	if m.mode != modeBrowse || m.focus != paneReader {
		t.Fatalf("expected jump to browse reader, mode=%v focus=%v", m.mode, m.focus)
	}
	if readCmd == nil {
		t.Fatal("expected readPathCmd on Enter")
	}
	next, _ = m.Update(readCmd())
	m = next.(Model)
	if m.currentDoc == nil || m.currentDoc.Path != "guides/quickstart.md" {
		t.Fatalf("expected guides/quickstart.md loaded, got %+v", m.currentDoc)
	}

	// Returning to 3 Overview and pressing Esc leaves findings table cleanly.
	m.mode = modeOverview
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = next.(Model)
	if m.auditUI.showFindings || m.mode != modeOverview {
		t.Fatalf("expected Esc to dismiss findings table, showFindings=%v mode=%v", m.auditUI.showFindings, m.mode)
	}

	// Non-fatal loader error leaves errMsg untouched.
	m.errMsg = ""
	next, _ = m.Update(auditLoadedMsg{err: errors.New("timeout")})
	m = next.(Model)
	if m.errMsg != "" {
		t.Fatalf("expected audit error to remain non-fatal, got %q", m.errMsg)
	}
}

func TestCLIAuditLoaderEndToEndCleanAndBroken(t *testing.T) {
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
  "categories": { "root": "Root." },
  "conventions": ["Keep links valid."]
}`
	if err := os.WriteFile(policyPath, []byte(policy), 0o600); err != nil {
		t.Fatal(err)
	}
	docPath := filepath.Join(docsDir, "overview.md")
	if err := os.WriteFile(docPath, []byte("# Atlas\n"), 0o600); err != nil {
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

	loader := NewCLIAuditLoader("node", cliScript, projectDir, "", "", "")
	if loader == nil {
		t.Fatal("expected non-nil audit loader")
	}
	clean, err := loader()
	if err != nil {
		t.Fatalf("clean audit failed: %v", err)
	}
	if !clean.OK || clean.Totals.Errors != 0 || clean.TotalDocs != 1 {
		t.Fatalf("unexpected clean audit: %+v", clean)
	}

	// Introduce a broken internal link: exit 1 still decodes completed JSON report.
	if err := os.WriteFile(docPath, []byte("# Atlas\n\nSee [broken](nope.md).\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	broken, err := loader()
	if err != nil {
		t.Fatalf("expected exit-1 audit JSON to decode cleanly, got err=%v", err)
	}
	if broken.OK || broken.Totals.Errors != 1 || len(broken.Findings) != 1 || broken.Findings[0].Code != "broken-link" {
		t.Fatalf("unexpected broken audit: %+v", broken)
	}
}
