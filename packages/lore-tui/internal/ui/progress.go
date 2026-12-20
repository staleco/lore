package ui

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
)

const (
	progressTimeout  = 5 * time.Second
	maxProgressBytes = 128 * 1024
)

// ProgressEntry mirrors Lore's opt-in local learning progress record.
type ProgressEntry struct {
	Topic     string `json:"topic"`
	Status    string `json:"status"`
	UpdatedAt string `json:"updatedAt"`
	Notes     string `json:"notes,omitempty"`
}

// ProgressReport mirrors the stdout JSON payload of `lore skill progress show --json`.
type ProgressReport struct {
	ProjectID string          `json:"projectId"`
	Entries   []ProgressEntry `json:"entries"`
}

// ProgressLoader fetches read-only opt-in learning progress without mutating storage.
type ProgressLoader func() (ProgressReport, error)

// ProgressStore delegates opt-in local learning progress reads and atomic writes to Lore's CLI.
type ProgressStore interface {
	Load() (ProgressReport, error)
	Record(topic, status string) (string, error)
	Remove(topic string) (string, error)
	Clear() (string, error)
}

type progressLoadedMsg struct {
	report ProgressReport
	err    error
}

// DecodeProgressJSON validates and decodes a bounded `lore skill progress show --json` payload.
func DecodeProgressJSON(raw []byte) (ProgressReport, error) {
	if len(raw) > maxProgressBytes {
		return ProgressReport{}, errors.New("progress payload exceeds 128 KiB limit")
	}
	var report ProgressReport
	if err := json.Unmarshal(raw, &report); err != nil {
		return ProgressReport{}, fmt.Errorf("invalid progress JSON: %w", err)
	}
	return report, nil
}

type cliProgressStore struct {
	nodeBin   string
	cliScript string
	workspace string
	project   string
}

// NewCLIProgressStore returns a CLI-backed progress store for a registered workspace or project.
// Returns nil when cliScript or project selector is missing (e.g. standalone --config mode).
func NewCLIProgressStore(nodeBin, cliScript, workspace, project string) ProgressStore {
	if cliScript == "" || (workspace == "" && project == "") {
		return nil
	}
	if nodeBin == "" {
		nodeBin = "node"
	}
	return &cliProgressStore{
		nodeBin:   nodeBin,
		cliScript: cliScript,
		workspace: workspace,
		project:   project,
	}
}

func (s *cliProgressStore) selectorArgs() []string {
	if s.workspace != "" {
		return []string{"--workspace", s.workspace}
	}
	return []string{"--project", s.project}
}

func (s *cliProgressStore) runCLI(subArgs ...string) ([]byte, error) {
	args := make([]string, 0, 3+len(subArgs)+2)
	args = append(args, s.cliScript, "skill", "progress")
	args = append(args, subArgs...)
	args = append(args, s.selectorArgs()...)

	ctx, cancel := context.WithTimeout(context.Background(), progressTimeout)
	defer cancel()

	cmd := exec.CommandContext(ctx, s.nodeBin, args...)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	raw, readErr := io.ReadAll(io.LimitReader(stdout, maxProgressBytes+1))
	waitErr := cmd.Wait()
	if readErr != nil {
		return nil, readErr
	}
	if waitErr != nil {
		msg := Sanitize(strings.TrimSpace(stderr.String()), false)
		if msg == "" {
			return nil, waitErr
		}
		return nil, errors.New(msg)
	}
	return raw, nil
}

func (s *cliProgressStore) Load() (ProgressReport, error) {
	raw, err := s.runCLI("show", "--json")
	if err != nil {
		return ProgressReport{}, err
	}
	return DecodeProgressJSON(raw)
}

func (s *cliProgressStore) Record(topic, status string) (string, error) {
	raw, err := s.runCLI("record", topic, "--status", status)
	if err != nil {
		return "", err
	}
	return Sanitize(strings.TrimSpace(string(raw)), false), nil
}

func (s *cliProgressStore) Remove(topic string) (string, error) {
	raw, err := s.runCLI("remove", topic)
	if err != nil {
		return "", err
	}
	return Sanitize(strings.TrimSpace(string(raw)), false), nil
}

func (s *cliProgressStore) Clear() (string, error) {
	raw, err := s.runCLI("clear", "--apply")
	if err != nil {
		return "", err
	}
	return Sanitize(strings.TrimSpace(string(raw)), false), nil
}

// NewCLIProgressLoader returns a read-only loader backed by `lore skill progress show --json`.
func NewCLIProgressLoader(nodeBin, cliScript, workspace, project string) ProgressLoader {
	store := NewCLIProgressStore(nodeBin, cliScript, workspace, project)
	return func() (ProgressReport, error) {
		if store == nil {
			return ProgressReport{}, nil
		}
		return store.Load()
	}
}

func formatProgressMarkdown(entries []ProgressEntry) string {
	if len(entries) == 0 {
		return ""
	}
	lines := []string{
		"## Saved learning progress (local, developer-owned)",
		"",
		"Press `p` to record a topic, `d` to remove one, or `X` to clear all (or use `lore skill progress`).",
		"",
	}
	for _, entry := range entries {
		topic := Sanitize(entry.Topic, false)
		status := Sanitize(entry.Status, false)
		date := Sanitize(entry.UpdatedAt, false)
		if len(date) > 10 {
			date = date[:10]
		}
		line := fmt.Sprintf("- `%s` — %s (%s)", topic, status, date)
		if entry.Notes != "" {
			line += ": " + Sanitize(entry.Notes, false)
		}
		lines = append(lines, line)
	}
	return strings.Join(lines, "\n")
}

func (m Model) loadProgress() tea.Cmd {
	if m.progressStore != nil {
		store := m.progressStore
		return func() tea.Msg {
			report, err := store.Load()
			return progressLoadedMsg{report: report, err: err}
		}
	}
	if m.progressLoader == nil {
		return nil
	}
	loader := m.progressLoader
	return func() tea.Msg {
		report, err := loader()
		return progressLoadedMsg{report: report, err: err}
	}
}

func (m Model) applyProgressLoaded(msg progressLoadedMsg) (tea.Model, tea.Cmd) {
	m.progressLoaded = true
	if msg.err != nil {
		return m, nil
	}
	m.progress = msg.report
	if m.selectedSkillName() == "learn" {
		if m.activeTemplateFormat() != "" {
			return m, m.loadSkillTemplate()
		}
		if m.currentPrompt != nil {
			m.renderPromptContent(*m.currentPrompt)
		}
	}
	return m, nil
}
