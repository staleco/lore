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
	templateTimeout  = 5 * time.Second
	maxTemplateBytes = 128 * 1024
)

var templateFormats = []string{"", "agent-skill", "slash-command", "vscode-prompt"}

// TemplateResult mirrors the stdout JSON payload of `lore skill template ... --json`.
type TemplateResult struct {
	Name              string `json:"name"`
	Format            string `json:"format"`
	SuggestedFileName string `json:"suggestedFileName"`
	Content           string `json:"content"`
}

// TemplateLoader renders a portable read-only skill template without mutating disk.
type TemplateLoader func(skill, format string) (TemplateResult, error)

type templateLoadedMsg struct {
	skill  string
	format string
	result TemplateResult
	err    error
}

// DecodeTemplateJSON validates and decodes a bounded `lore skill template --json` payload.
func DecodeTemplateJSON(raw []byte) (TemplateResult, error) {
	if len(raw) > maxTemplateBytes {
		return TemplateResult{}, errors.New("template payload exceeds 128 KiB limit")
	}
	var result TemplateResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return TemplateResult{}, fmt.Errorf("invalid template JSON: %w", err)
	}
	if strings.TrimSpace(result.Name) == "" || strings.TrimSpace(result.Format) == "" {
		return TemplateResult{}, errors.New("template JSON missing name or format")
	}
	return result, nil
}

// NewCLITemplateLoader returns a read-only loader backed by `lore skill template ... --json`.
// Returns nil when cliScript or registered project selector is absent (standalone --config mode).
func NewCLITemplateLoader(nodeBin, cliScript, workspace, project string) TemplateLoader {
	if cliScript == "" || (workspace == "" && project == "") {
		return nil
	}
	if nodeBin == "" {
		nodeBin = "node"
	}
	return func(skill, format string) (TemplateResult, error) {
		args := []string{cliScript, "skill", "template", skill, "--format", format}
		if workspace != "" {
			args = append(args, "--workspace", workspace)
		} else {
			args = append(args, "--project", project)
		}
		args = append(args, "--json")

		ctx, cancel := context.WithTimeout(context.Background(), templateTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, nodeBin, args...)
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			return TemplateResult{}, err
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			return TemplateResult{}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(stdout, maxTemplateBytes+1))
		waitErr := cmd.Wait()
		if readErr != nil {
			return TemplateResult{}, readErr
		}
		if waitErr != nil {
			msg := Sanitize(strings.TrimSpace(stderr.String()), false)
			if msg == "" {
				return TemplateResult{}, waitErr
			}
			return TemplateResult{}, errors.New(msg)
		}
		return DecodeTemplateJSON(raw)
	}
}

func (m Model) activeTemplateFormat() string {
	idx := m.templateFormatIdx
	if idx < 0 || idx >= len(templateFormats) {
		return ""
	}
	return templateFormats[idx]
}

func (m Model) loadSkillTemplate() tea.Cmd {
	format := m.activeTemplateFormat()
	skill := m.selectedSkillName()
	if m.templateLoader == nil || format == "" || skill == "" {
		return nil
	}
	loader := m.templateLoader
	return func() tea.Msg {
		res, err := loader(skill, format)
		return templateLoadedMsg{skill: skill, format: format, result: res, err: err}
	}
}

func (m *Model) renderTemplateContent(res TemplateResult) {
	safeName := Sanitize(res.SuggestedFileName, false)
	safeFormat := Sanitize(res.Format, false)
	safeBody := strings.TrimRight(Sanitize(res.Content, true), "\n")
	header := fmt.Sprintf(
		"## Portable template preview (%s)\n\nSuggested file: `%s` · Press `e` to cycle formats (read-only; no files written).\n\n````markdown\n%s\n````",
		safeFormat,
		safeName,
		safeBody,
	)
	m.skillViewport.SetContent(m.renderMarkdown(header, m.skillViewport.Width()))
	m.skillViewport.GotoTop()
}

func (m Model) cycleSkillTemplate() (tea.Model, tea.Cmd) {
	if len(m.prompts) == 0 {
		return m, nil
	}
	if m.templateLoader == nil {
		m.statusNotice = "Template preview requires a registered --workspace or --project (or run lore skill template)."
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = ""
	m.templateFormatIdx = (m.templateFormatIdx + 1) % len(templateFormats)
	if m.activeTemplateFormat() == "" {
		m.currentTemplate = nil
		if m.currentPrompt != nil {
			m.renderPromptContent(*m.currentPrompt)
			return m, nil
		}
		m.loading = true
		return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
	}
	m.loading = true
	return m, tea.Batch(m.loadSkillTemplate(), m.spinner.Tick)
}

func (m Model) applyTemplateLoaded(msg templateLoadedMsg) (tea.Model, tea.Cmd) {
	m.loading = false
	if msg.err != nil {
		m.errMsg = Sanitize(msg.err.Error(), false)
		return m, nil
	}
	if msg.skill != m.selectedSkillName() || msg.format != m.activeTemplateFormat() {
		return m, nil
	}
	m.errMsg = ""
	res := msg.result
	m.currentTemplate = &res
	m.renderTemplateContent(res)
	return m, nil
}
