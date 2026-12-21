package ui

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
)

type fakeProgressStore struct {
	projectID   string
	entries     []ProgressEntry
	recordCalls int
	removeCalls int
	clearCalls  int
	lastTopic   string
	lastStatus  string
}

func (f *fakeProgressStore) Load() (ProgressReport, error) {
	out := make([]ProgressEntry, len(f.entries))
	copy(out, f.entries)
	return ProgressReport{ProjectID: f.projectID, Entries: out}, nil
}

func (f *fakeProgressStore) Record(topic, status string) (string, error) {
	f.recordCalls++
	f.lastTopic = topic
	f.lastStatus = status
	for i := range f.entries {
		if f.entries[i].Topic == topic {
			f.entries[i].Status = status
			return "Updated learning progress for " + f.projectID + ": " + topic + " (" + status + ").", nil
		}
	}
	f.entries = append(f.entries, ProgressEntry{
		Topic:     topic,
		Status:    status,
		UpdatedAt: "2026-12-19T23:00:00.000Z",
	})
	return "Recorded learning progress for " + f.projectID + ": " + topic + " (" + status + ").", nil
}

func (f *fakeProgressStore) Remove(topic string) (string, error) {
	f.removeCalls++
	f.lastTopic = topic
	kept := f.entries[:0]
	for _, e := range f.entries {
		if e.Topic != topic {
			kept = append(kept, e)
		}
	}
	f.entries = kept
	return "Removed topic " + topic + ".", nil
}

func (f *fakeProgressStore) Clear() (string, error) {
	f.clearCalls++
	f.entries = nil
	return "Cleared saved learning progress for " + f.projectID + ".", nil
}

func setupLearnSkillsModel(t *testing.T, store ProgressStore) Model {
	t.Helper()
	svc := sampleSkillsService()
	m := NewModelWithTheme(svc, NewTheme(true, true))
	m.progressStore = store
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)
	m.mode = modeSkills
	listed, err := svc.ListPrompts()
	if err != nil {
		t.Fatal(err)
	}
	next, _ = m.Update(promptsListedMsg{prompts: listed.Prompts})
	m = next.(Model)
	m.skillSelected = 1 // learn
	next, _ = m.Update(m.loadSelectedPrompt()())
	m = next.(Model)
	if store != nil {
		next, _ = m.Update(m.loadProgress()())
		m = next.(Model)
	}
	return m
}

func runBatchAction(t *testing.T, cmd tea.Cmd) progressActionMsg {
	t.Helper()
	if cmd == nil {
		t.Fatal("expected non-nil command")
	}
	msg := cmd()
	if action, ok := msg.(progressActionMsg); ok {
		return action
	}
	if batch, ok := msg.(tea.BatchMsg); ok {
		for _, sub := range batch {
			if sub == nil {
				continue
			}
			if action, ok := sub().(progressActionMsg); ok {
				return action
			}
		}
	}
	t.Fatalf("did not find progressActionMsg in %T", msg)
	return progressActionMsg{}
}

func TestProgressRecordFlowPrefillCycleCancelAndConfirm(t *testing.T) {
	store := &fakeProgressStore{projectID: "atlas"}
	m := setupLearnSkillsModel(t, store)
	m.skillFocus = "idempotency"

	// Open record prompt with p: prefilled from skillFocus, default status in-progress.
	next, _ := m.Update(tea.KeyPressMsg{Code: 'p', Text: "p"})
	m = next.(Model)
	if m.progressUI.kind != progressActionRecordInput {
		t.Fatalf("expected progressActionRecordInput, got %v", m.progressUI.kind)
	}
	if got := m.progressUI.topicInput.Value(); got != "idempotency" {
		t.Fatalf("expected prefilled topic idempotency, got %q", got)
	}
	if got := m.currentProgressStatus(); got != "in-progress" {
		t.Fatalf("expected initial status in-progress, got %q", got)
	}

	// Tab cycles status: in-progress -> completed -> skipped -> in-progress -> completed.
	for _, want := range []string{"completed", "skipped", "in-progress", "completed"} {
		next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyTab})
		m = next.(Model)
		if got := m.currentProgressStatus(); got != want {
			t.Fatalf("expected status %q, got %q", want, got)
		}
	}

	// Enter moves to [y/N] confirmation; pressing n cancels with zero writes.
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	if m.progressUI.kind != progressActionRecordConfirm {
		t.Fatalf("expected progressActionRecordConfirm, got %v", m.progressUI.kind)
	}
	if !strings.Contains(m.View().Content, "[y/N]") {
		t.Fatalf("expected [y/N] prompt in view:\n%s", m.View().Content)
	}
	next, _ = m.Update(tea.KeyPressMsg{Code: 'n', Text: "n"})
	m = next.(Model)
	if m.progressActionActive() || store.recordCalls != 0 {
		t.Fatalf("cancel should not write (active=%v, calls=%d)", m.progressActionActive(), store.recordCalls)
	}

	// Confirm with y: records topic, reloads progress, updates viewport and status notice.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'p', Text: "p"})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyTab})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	next, cmd := m.Update(tea.KeyPressMsg{Code: 'y', Text: "y"})
	m = next.(Model)
	actionMsg := runBatchAction(t, cmd)
	next, reloadCmd := m.Update(actionMsg)
	m = next.(Model)
	if reloadCmd == nil {
		t.Fatal("expected reload command after record")
	}
	next, _ = m.Update(reloadCmd())
	m = next.(Model)

	if store.recordCalls != 1 || store.lastTopic != "idempotency" || store.lastStatus != "completed" {
		t.Fatalf("unexpected store record call: calls=%d topic=%q status=%q", store.recordCalls, store.lastTopic, store.lastStatus)
	}
	if !strings.Contains(m.skillViewport.View(), "idempotency") || !strings.Contains(m.skillViewport.View(), "completed") {
		t.Fatalf("expected recorded topic in learn viewport:\n%s", m.skillViewport.View())
	}
	if !strings.Contains(m.View().Content, "Recorded learning progress") {
		t.Fatalf("expected footer notice in view:\n%s", m.View().Content)
	}
}

func TestProgressRemoveAndClearRequireConfirmation(t *testing.T) {
	store := &fakeProgressStore{
		projectID: "atlas",
		entries: []ProgressEntry{
			{Topic: "idempotency", Status: "completed", UpdatedAt: "2026-12-19T23:00:00.000Z"},
			{Topic: "queues", Status: "in-progress", UpdatedAt: "2026-12-19T23:01:00.000Z"},
		},
	}
	m := setupLearnSkillsModel(t, store)

	// Press d, cycle to queues, Enter, cancel with n.
	next, _ := m.Update(tea.KeyPressMsg{Code: 'd', Text: "d"})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = next.(Model)
	if m.progressUI.pendingTopic != "queues" {
		t.Fatalf("expected queues selected, got %q", m.progressUI.pendingTopic)
	}
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: 'n', Text: "n"})
	m = next.(Model)
	if store.removeCalls != 0 {
		t.Fatalf("cancel must not call Remove, got %d", store.removeCalls)
	}

	// Confirm removal of queues.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'd', Text: "d"})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	next, cmd := m.Update(tea.KeyPressMsg{Code: 'y', Text: "y"})
	m = next.(Model)
	next, reloadCmd := m.Update(runBatchAction(t, cmd))
	m = next.(Model)
	next, _ = m.Update(reloadCmd())
	m = next.(Model)
	if store.removeCalls != 1 || store.lastTopic != "queues" || len(m.progress.Entries) != 1 {
		t.Fatalf("expected queues removed, calls=%d entries=%+v", store.removeCalls, m.progress.Entries)
	}

	// Press X to clear: cancel first, then confirm.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'X', Text: "X"})
	m = next.(Model)
	if m.progressUI.kind != progressActionClearConfirm {
		t.Fatalf("expected progressActionClearConfirm, got %v", m.progressUI.kind)
	}
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = next.(Model)
	if store.clearCalls != 0 {
		t.Fatalf("cancel must not call Clear, got %d", store.clearCalls)
	}

	next, _ = m.Update(tea.KeyPressMsg{Code: 'X', Text: "X"})
	m = next.(Model)
	next, cmd = m.Update(tea.KeyPressMsg{Code: 'y', Text: "y"})
	m = next.(Model)
	next, reloadCmd = m.Update(runBatchAction(t, cmd))
	m = next.(Model)
	next, _ = m.Update(reloadCmd())
	m = next.(Model)
	if store.clearCalls != 1 || len(m.progress.Entries) != 0 {
		t.Fatalf("expected empty progress after clear, calls=%d entries=%+v", store.clearCalls, m.progress.Entries)
	}
	if strings.Contains(m.skillViewport.View(), "Saved learning progress") {
		t.Fatalf("expected progress section removed after clear:\n%s", m.skillViewport.View())
	}
}

func TestProgressActionsGuardedBySkillAndStore(t *testing.T) {
	store := &fakeProgressStore{projectID: "atlas"}
	m := setupLearnSkillsModel(t, store)

	// On onboard (index 0), p/d/X do nothing.
	m.skillSelected = 0
	for _, key := range []rune{'p', 'd', 'X'} {
		next, _ := m.Update(tea.KeyPressMsg{Code: key, Text: string(key)})
		m = next.(Model)
		if m.progressActionActive() {
			t.Fatalf("key %q should not activate progress on onboard", key)
		}
	}

	// On learn without ProgressStore (--config mode), shows non-destructive notice.
	m = setupLearnSkillsModel(t, nil)
	next, _ := m.Update(tea.KeyPressMsg{Code: 'p', Text: "p"})
	m = next.(Model)
	if m.progressActionActive() {
		t.Fatal("p should not open record modal without ProgressStore")
	}
	if !strings.Contains(m.statusNotice, "registered --workspace or --project") {
		t.Fatalf("expected registered-project notice, got %q", m.statusNotice)
	}
}

func TestCLIProgressStoreEndToEndRoundTrip(t *testing.T) {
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

	store := NewCLIProgressStore("node", cliScript, projectDir, "")
	if store == nil {
		t.Fatal("expected non-nil CLI progress store")
	}

	// Initial Load returns empty and leaves zero progress directory on disk.
	report, err := store.Load()
	if err != nil {
		t.Fatalf("initial Load: %v", err)
	}
	if report.ProjectID != "atlas" || len(report.Entries) != 0 {
		t.Fatalf("unexpected initial report: %+v", report)
	}
	progressFile := filepath.Join(xdgDir, "lore", "progress", "atlas.json")
	if _, err := os.Stat(progressFile); !os.IsNotExist(err) {
		t.Fatalf("expected no progress file on read-only Load, stat err=%v", err)
	}

	// Record, update, load, remove, record again, clear.
	if _, err := store.Record("idempotency", "in-progress"); err != nil {
		t.Fatalf("Record in-progress: %v", err)
	}
	if _, err := store.Record("idempotency", "completed"); err != nil {
		t.Fatalf("Record completed: %v", err)
	}
	report, err = store.Load()
	if err != nil || len(report.Entries) != 1 || report.Entries[0].Status != "completed" {
		t.Fatalf("unexpected report after Record: err=%v report=%+v", err, report)
	}

	if _, err := store.Remove("idempotency"); err != nil {
		t.Fatalf("Remove: %v", err)
	}
	if _, err := os.Stat(progressFile); !os.IsNotExist(err) {
		t.Fatalf("expected progress file removed when last topic deleted, stat err=%v", err)
	}

	if _, err := store.Record("queues", "skipped"); err != nil {
		t.Fatalf("Record queues: %v", err)
	}
	if _, err := store.Clear(); err != nil {
		t.Fatalf("Clear: %v", err)
	}
	if _, err := os.Stat(progressFile); !os.IsNotExist(err) {
		t.Fatalf("expected progress file removed after Clear, stat err=%v", err)
	}
}
