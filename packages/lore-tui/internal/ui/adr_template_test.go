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

func runBatchAdrTemplate(t *testing.T, cmd tea.Cmd) adrTemplateLoadedMsg {
	t.Helper()
	if cmd == nil {
		t.Fatal("expected non-nil command")
	}
	msg := cmd()
	if tmpl, ok := msg.(adrTemplateLoadedMsg); ok {
		return tmpl
	}
	if batch, ok := msg.(tea.BatchMsg); ok {
		for _, sub := range batch {
			if sub == nil {
				continue
			}
			if tmpl, ok := sub().(adrTemplateLoadedMsg); ok {
				return tmpl
			}
		}
	}
	t.Fatalf("did not find adrTemplateLoadedMsg in %T", msg)
	return adrTemplateLoadedMsg{}
}

func TestDecodeAdrTemplateJSON(t *testing.T) {
	raw := []byte(`{
		"number": "0005",
		"slug": "use-retry-queue",
		"suggestedPath": "decisions/0005-use-retry-queue.md",
		"bucketDirectory": null,
		"title": "Use retry queue",
		"date": "2026-12-20",
		"status": "proposed",
		"content": "---\nnumber: '0005'\n---\n# Use retry queue\n"
	}`)
	got, err := DecodeAdrTemplateJSON(raw)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	if got.Number != "0005" || got.SuggestedPath != "decisions/0005-use-retry-queue.md" {
		t.Fatalf("unexpected decoded ADR template: %+v", got)
	}

	if _, err := DecodeAdrTemplateJSON([]byte(`{bad`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}
	if _, err := DecodeAdrTemplateJSON([]byte(`{"number":"0005"}`)); err == nil {
		t.Fatal("expected error when suggestedPath is missing")
	}
	if _, err := DecodeAdrTemplateJSON(bytes.Repeat([]byte("a"), maxAdrTemplateBytes+1)); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestAdrViewTemplatePromptPreviewAndDismiss(t *testing.T) {
	svc := richTableService()
	var receivedTitle string
	loader := func(title string) (AdrTemplateResult, error) {
		receivedTitle = title
		if title == "fail" {
			return AdrTemplateResult{}, errors.New("Cannot preview next ADR\x1b[31m")
		}
		return AdrTemplateResult{
			Number:        "0003",
			Slug:          "use-retry-queue",
			SuggestedPath: "decisions/0003-use-retry-queue.md",
			Title:         title,
			Date:          "2026-12-20",
			Status:        "proposed",
			Content:       "---\nnumber: '0003'\n---\n# " + title + "\x1b[31m\n",
		}, nil
	}

	m := NewModelWithTheme(svc, NewTheme(true, true)).WithAdrTemplateLoader(loader)
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	next, _ = m.Update(m.loadInitial()())
	m = next.(Model)
	m.mode = modeAdrTable
	next, _ = m.Update(m.loadAdrs()())
	m = next.(Model)

	// Open inline title prompt with n.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'n', Text: "n"})
	m = next.(Model)
	if !m.adrTemplateUI.editing {
		t.Fatal("expected ADR template title input to be active")
	}
	// Typing 'q' while editing must enter the title, not quit.
	m.adrTemplateUI.input.SetValue("Use retry queue")
	next, cmd := m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	if m.adrTemplateUI.editing {
		t.Fatal("expected title input to close after Enter")
	}
	next, _ = m.Update(runBatchAdrTemplate(t, cmd))
	m = next.(Model)

	if receivedTitle != "Use retry queue" {
		t.Fatalf("expected title %q, got %q", "Use retry queue", receivedTitle)
	}
	if m.adrTemplateUI.preview == nil {
		t.Fatal("expected ADR template preview to be populated")
	}
	pane := m.renderAdrTablePane(104, 24)
	if !strings.Contains(pane, "decisions/0003-use-retry-queue.md") {
		t.Fatalf("expected suggestedPath in preview pane:\n%s", pane)
	}
	if strings.Contains(pane, "\x1b[31m") {
		t.Fatal("raw ANSI escape leaked into ADR template preview")
	}

	// Esc dismisses preview back to the ADR table while staying in 2 ADRs.
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = next.(Model)
	if m.adrTemplateUI.preview != nil || m.mode != modeAdrTable {
		t.Fatalf("expected Esc to return to ADR table, preview=%v mode=%v", m.adrTemplateUI.preview, m.mode)
	}

	// Error path sanitizes stderr without crashing.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'n', Text: "n"})
	m = next.(Model)
	m.adrTemplateUI.input.SetValue("fail")
	next, cmd = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	next, _ = m.Update(runBatchAdrTemplate(t, cmd))
	m = next.(Model)
	if m.errMsg == "" || strings.Contains(m.errMsg, "\x1b[31m") {
		t.Fatalf("expected sanitized error message, got %q", m.errMsg)
	}
}

func TestAdrTemplateNoticeWhenStandaloneConfigMode(t *testing.T) {
	svc := richTableService()
	m := NewModelWithTheme(svc, NewTheme(true, true))
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	m.mode = modeAdrTable

	next, _ = m.Update(tea.KeyPressMsg{Code: 'n', Text: "n"})
	m = next.(Model)
	if m.adrTemplateUI.editing {
		t.Fatal("expected ADR template prompt disabled without loader")
	}
	if !strings.Contains(m.statusNotice, "registered --workspace or --project") {
		t.Fatalf("expected non-destructive notice, got %q", m.statusNotice)
	}
}

func TestCLIAdrTemplateLoaderEndToEndReadOnly(t *testing.T) {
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
	decisionsDir := filepath.Join(projectDir, "docs", "decisions")
	if err := os.MkdirAll(decisionsDir, 0o755); err != nil {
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
  "categories": { "decisions": "Decisions." },
  "conventions": ["Keep ADRs concise."]
}`
	if err := os.WriteFile(policyPath, []byte(policy), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(
		filepath.Join(decisionsDir, "0004-ownership.md"),
		[]byte("---\nnumber: '0004'\ntitle: Ownership\nstatus: accepted\n---\nBody.\n"),
		0o600,
	); err != nil {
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

	loader := NewCLIAdrTemplateLoader("node", cliScript, projectDir, "")
	if loader == nil {
		t.Fatal("expected non-nil ADR template loader")
	}

	res, err := loader("Use retry queue")
	if err != nil {
		t.Fatalf("loader failed: %v", err)
	}
	if res.Number != "0005" || res.SuggestedPath != "decisions/0005-use-retry-queue.md" {
		t.Fatalf("unexpected ADR template result: %+v", res)
	}
	if !strings.Contains(res.Content, "# Use retry queue") || strings.Contains(res.Content, tmp) {
		t.Fatalf("unexpected template content:\n%s", res.Content)
	}
	if _, err := os.Stat(filepath.Join(decisionsDir, "0005-use-retry-queue.md")); !os.IsNotExist(err) {
		t.Fatalf("read-only ADR template preview must not create any file, stat err=%v", err)
	}
}
