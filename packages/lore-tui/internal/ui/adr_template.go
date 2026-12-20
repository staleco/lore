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

	"charm.land/bubbles/v2/textinput"
	"charm.land/bubbles/v2/viewport"
	tea "charm.land/bubbletea/v2"
)

const (
	adrTemplateTimeout  = 5 * time.Second
	maxAdrTemplateBytes = 128 * 1024
)

// AdrTemplateResult mirrors the stdout JSON payload of `lore adr template TITLE ... --json`.
type AdrTemplateResult struct {
	Number          string  `json:"number"`
	Slug            string  `json:"slug"`
	SuggestedPath   string  `json:"suggestedPath"`
	BucketDirectory *string `json:"bucketDirectory"`
	Title           string  `json:"title"`
	Date            string  `json:"date"`
	Status          string  `json:"status"`
	Content         string  `json:"content"`
}

// AdrTemplateLoader renders a read-only numbered ADR scaffold without creating files.
type AdrTemplateLoader func(title string) (AdrTemplateResult, error)

type adrTemplateLoadedMsg struct {
	result AdrTemplateResult
	err    error
}

type adrTemplateState struct {
	editing  bool
	input    textinput.Model
	preview  *AdrTemplateResult
	viewport viewport.Model
}

func newAdrTemplateState() adrTemplateState {
	ti := textinput.New()
	ti.Placeholder = "New ADR title... (Enter to preview, Esc to cancel)"
	ti.Prompt = "ADR title: "
	ti.CharLimit = 120
	return adrTemplateState{
		input:    ti,
		viewport: viewport.New(viewport.WithWidth(60), viewport.WithHeight(16)),
	}
}

// DecodeAdrTemplateJSON validates and decodes a bounded `lore adr template --json` payload.
func DecodeAdrTemplateJSON(raw []byte) (AdrTemplateResult, error) {
	if len(raw) > maxAdrTemplateBytes {
		return AdrTemplateResult{}, errors.New("ADR template payload exceeds 128 KiB limit")
	}
	var result AdrTemplateResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return AdrTemplateResult{}, fmt.Errorf("invalid ADR template JSON: %w", err)
	}
	if strings.TrimSpace(result.Number) == "" || strings.TrimSpace(result.SuggestedPath) == "" {
		return AdrTemplateResult{}, errors.New("ADR template JSON missing number or suggestedPath")
	}
	return result, nil
}

// NewCLIAdrTemplateLoader returns a read-only loader backed by `lore adr template ... --json`.
// Returns nil when cliScript or registered project selector is absent (standalone --config mode).
func NewCLIAdrTemplateLoader(nodeBin, cliScript, workspace, project string) AdrTemplateLoader {
	if cliScript == "" || (workspace == "" && project == "") {
		return nil
	}
	if nodeBin == "" {
		nodeBin = "node"
	}
	return func(title string) (AdrTemplateResult, error) {
		args := []string{cliScript, "adr", "template", title}
		if workspace != "" {
			args = append(args, "--workspace", workspace)
		} else {
			args = append(args, "--project", project)
		}
		args = append(args, "--json")

		ctx, cancel := context.WithTimeout(context.Background(), adrTemplateTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, nodeBin, args...)
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			return AdrTemplateResult{}, err
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			return AdrTemplateResult{}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(stdout, maxAdrTemplateBytes+1))
		waitErr := cmd.Wait()
		if readErr != nil {
			return AdrTemplateResult{}, readErr
		}
		if waitErr != nil {
			msg := Sanitize(strings.TrimSpace(stderr.String()), false)
			if msg == "" {
				return AdrTemplateResult{}, waitErr
			}
			return AdrTemplateResult{}, errors.New(msg)
		}
		return DecodeAdrTemplateJSON(raw)
	}
}

func (m Model) loadAdrTemplate(title string) tea.Cmd {
	if m.adrTemplateLoader == nil {
		return nil
	}
	loader := m.adrTemplateLoader
	return func() tea.Msg {
		res, err := loader(title)
		return adrTemplateLoadedMsg{result: res, err: err}
	}
}

func (m *Model) renderAdrTemplateContent(res AdrTemplateResult) {
	safePath := Sanitize(res.SuggestedPath, false)
	safeBody := strings.TrimRight(Sanitize(res.Content, true), "\n")
	doc := fmt.Sprintf(
		"## ADR template preview (read-only)\n\nSuggested path: `%s` · No file written. Press `n` for another title or `Esc` to return to the ADR table.\n\n````markdown\n%s\n````",
		safePath,
		safeBody,
	)
	m.adrTemplateUI.viewport.SetContent(m.renderMarkdown(doc, m.adrTemplateUI.viewport.Width()))
	m.adrTemplateUI.viewport.GotoTop()
}

func (m Model) openAdrTemplatePrompt() (tea.Model, tea.Cmd) {
	if m.adrTemplateLoader == nil {
		m.statusNotice = "ADR template preview requires a registered --workspace or --project (or run lore adr template)."
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = ""
	m.adrTemplateUI.editing = true
	m.adrTemplateUI.input.SetValue("")
	return m, m.adrTemplateUI.input.Focus()
}

func (m Model) handleAdrTemplateInputKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.adrTemplateUI.editing = false
		m.adrTemplateUI.input.Blur()
		return m, nil
	case "enter":
		title := strings.TrimSpace(m.adrTemplateUI.input.Value())
		m.adrTemplateUI.editing = false
		m.adrTemplateUI.input.Blur()
		if title == "" {
			m.errMsg = "Provide a non-empty ADR title."
			return m, nil
		}
		m.errMsg = ""
		m.loading = true
		return m, tea.Batch(m.loadAdrTemplate(title), m.spinner.Tick)
	}
	var cmd tea.Cmd
	m.adrTemplateUI.input, cmd = m.adrTemplateUI.input.Update(msg)
	return m, cmd
}

func (m Model) applyAdrTemplateLoaded(msg adrTemplateLoadedMsg) (tea.Model, tea.Cmd) {
	m.loading = false
	if msg.err != nil {
		m.errMsg = Sanitize(msg.err.Error(), false)
		return m, nil
	}
	m.errMsg = ""
	res := msg.result
	m.adrTemplateUI.preview = &res
	m.renderAdrTemplateContent(res)
	return m, nil
}
