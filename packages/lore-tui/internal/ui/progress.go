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

// NewCLIProgressLoader returns a read-only loader backed by `lore skill progress show --json`.
func NewCLIProgressLoader(nodeBin, cliScript, workspace, project string) ProgressLoader {
	if nodeBin == "" {
		nodeBin = "node"
	}
	return func() (ProgressReport, error) {
		if cliScript == "" || (workspace == "" && project == "") {
			return ProgressReport{}, nil
		}
		args := []string{cliScript, "skill", "progress", "show"}
		if workspace != "" {
			args = append(args, "--workspace", workspace)
		} else {
			args = append(args, "--project", project)
		}
		args = append(args, "--json")

		ctx, cancel := context.WithTimeout(context.Background(), progressTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, nodeBin, args...)
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			return ProgressReport{}, err
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			return ProgressReport{}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(stdout, maxProgressBytes+1))
		waitErr := cmd.Wait()
		if readErr != nil {
			return ProgressReport{}, readErr
		}
		if waitErr != nil {
			msg := Sanitize(strings.TrimSpace(stderr.String()), false)
			if msg == "" {
				return ProgressReport{}, waitErr
			}
			return ProgressReport{}, errors.New(msg)
		}
		return DecodeProgressJSON(raw)
	}
}

func formatProgressMarkdown(entries []ProgressEntry) string {
	if len(entries) == 0 {
		return ""
	}
	lines := []string{
		"## Saved learning progress (local, developer-owned)",
		"",
		"Use `lore skill progress` in the CLI to update or clear saved topics.",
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
	if m.currentPrompt != nil && m.selectedSkillName() == "learn" {
		m.renderPromptContent(*m.currentPrompt)
	}
	return m, nil
}
