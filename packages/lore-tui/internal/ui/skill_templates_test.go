package ui

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
)

func runBatchTemplate(t *testing.T, cmd tea.Cmd) templateLoadedMsg {
	t.Helper()
	if cmd == nil {
		t.Fatal("expected non-nil command")
	}
	msg := cmd()
	if tmpl, ok := msg.(templateLoadedMsg); ok {
		return tmpl
	}
	if batch, ok := msg.(tea.BatchMsg); ok {
		for _, sub := range batch {
			if sub == nil {
				continue
			}
			if tmpl, ok := sub().(templateLoadedMsg); ok {
				return tmpl
			}
		}
	}
	t.Fatalf("did not find templateLoadedMsg in %T", msg)
	return templateLoadedMsg{}
}

func TestDecodeTemplateJSON(t *testing.T) {
	raw := []byte(`{
		"name": "review",
		"format": "slash-command",
		"suggestedFileName": "review.md",
		"content": "---\ndescription: \"Review\"\n---\n"
	}`)
	got, err := DecodeTemplateJSON(raw)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	if got.Name != "review" || got.Format != "slash-command" || got.SuggestedFileName != "review.md" {
		t.Fatalf("unexpected decoded template: %+v", got)
	}

	if _, err := DecodeTemplateJSON([]byte(`{invalid`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}
	if _, err := DecodeTemplateJSON([]byte(`{"name":"review"}`)); err == nil {
		t.Fatal("expected error when format is missing")
	}
	oversized := bytes.Repeat([]byte("a"), maxTemplateBytes+1)
	if _, err := DecodeTemplateJSON(oversized); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestSkillsViewCyclesTemplateFormatsAndNavigates(t *testing.T) {
	svc := sampleSkillsService()
	var calls []string
	loader := func(skill, format string) (TemplateResult, error) {
		calls = append(calls, skill+":"+format)
		files := map[string]string{
			"agent-skill":   "lore-" + skill + "/SKILL.md",
			"slash-command": skill + ".md",
			"vscode-prompt": "lore-" + skill + ".prompt.md",
		}
		return TemplateResult{
			Name:              skill,
			Format:            format,
			SuggestedFileName: files[format],
			Content:           "---\nname: " + skill + "\n---\n# Template " + format + "\x1b[31m\n",
		}, nil
	}

	m := NewModelWithTheme(svc, NewTheme(true, true)).WithTemplateLoader(loader)
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	m.mode = modeSkills
	listed, err := svc.ListPrompts()
	if err != nil {
		t.Fatal(err)
	}
	next, _ = m.Update(promptsListedMsg{prompts: listed.Prompts})
	m = next.(Model)
	next, _ = m.Update(m.loadSelectedPrompt()())
	m = next.(Model)

	// Cycle through agent-skill -> slash-command -> vscode-prompt.
	for _, wantFormat := range []string{"agent-skill", "slash-command", "vscode-prompt"} {
		next, cmd := m.Update(tea.KeyPressMsg{Code: 'e', Text: "e"})
		m = next.(Model)
		if got := m.activeTemplateFormat(); got != wantFormat {
			t.Fatalf("expected format %q, got %q", wantFormat, got)
		}
		next, _ = m.Update(runBatchTemplate(t, cmd))
		m = next.(Model)
		meta := m.renderSkillMeta(100)
		if !strings.Contains(meta, "template: "+wantFormat) {
			t.Fatalf("expected template pill for %s in meta:\n%s", wantFormat, meta)
		}
		if strings.Contains(m.skillViewport.View(), "\x1b[31m") {
			t.Fatal("raw ANSI escape leaked into template viewport")
		}
	}

	// Navigating down to learn reloads active template format (vscode-prompt) for learn.
	next, cmd := m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = next.(Model)
	next, _ = m.Update(runBatchTemplate(t, cmd))
	m = next.(Model)
	if !strings.Contains(m.renderSkillMeta(100), "file: lore-learn.prompt.md") {
		t.Fatalf("expected learn template filename pill:\n%s", m.renderSkillMeta(100))
	}

	// One more press of e cycles back to live MCP prompt view.
	next, cmd = m.Update(tea.KeyPressMsg{Code: 'e', Text: "e"})
	m = next.(Model)
	if m.activeTemplateFormat() != "" {
		t.Fatalf("expected empty template format after full cycle, got %q", m.activeTemplateFormat())
	}
	if cmd == nil {
		t.Fatal("expected prompt reload command after returning from template on new skill")
	}
	if len(calls) != 4 || calls[3] != "learn:vscode-prompt" {
		t.Fatalf("unexpected template loader calls: %v", calls)
	}
}

func TestSkillTemplateNoticeWhenStandaloneConfigMode(t *testing.T) {
	svc := sampleSkillsService()
	m := NewModelWithTheme(svc, NewTheme(true, true))
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	m.mode = modeSkills
	listed, _ := svc.ListPrompts()
	next, _ = m.Update(promptsListedMsg{prompts: listed.Prompts})
	m = next.(Model)

	next, _ = m.Update(tea.KeyPressMsg{Code: 'e', Text: "e"})
	m = next.(Model)
	if m.activeTemplateFormat() != "" {
		t.Fatalf("expected template preview inactive without loader, got %q", m.activeTemplateFormat())
	}
	if !strings.Contains(m.statusNotice, "registered --workspace or --project") {
		t.Fatalf("expected non-destructive notice, got %q", m.statusNotice)
	}
}

func TestCLITemplateLoaderEndToEndReadOnly(t *testing.T) {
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
  "conventions": ["Use Atlas idempotency keys."]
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

	loader := NewCLITemplateLoader("node", cliScript, projectDir, "")
	if loader == nil {
		t.Fatal("expected non-nil template loader")
	}

	res, err := loader("review", "slash-command")
	if err != nil {
		t.Fatalf("loader failed: %v", err)
	}
	if res.Name != "review" || res.Format != "slash-command" || res.SuggestedFileName != "review.md" {
		t.Fatalf("unexpected template result: %+v", res)
	}
	if !strings.Contains(res.Content, "$ARGUMENTS") || !strings.Contains(res.Content, "Use Atlas idempotency keys.") {
		t.Fatalf("expected bound slash-command content:\n%s", res.Content)
	}
	if strings.Contains(res.Content, tmp) {
		t.Fatal("template content must not disclose workstation paths")
	}
	if _, err := os.Stat(filepath.Join(xdgDir, "lore", "progress")); !os.IsNotExist(err) {
		t.Fatalf("read-only template preview must not create progress directory, stat err=%v", err)
	}
}
