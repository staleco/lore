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

	"charm.land/bubbles/v2/table"
	tea "charm.land/bubbletea/v2"
)

const (
	auditTimeout  = 10 * time.Second
	maxAuditBytes = 512 * 1024
)

// AuditFinding mirrors one sanitized finding from `lore docs check --json`.
type AuditFinding struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Path     string `json:"path"`
	Line     int    `json:"line,omitempty"`
	Target   string `json:"target,omitempty"`
	Message  string `json:"message"`
}

// AuditTotals mirrors the error/warning totals from `lore docs check --json`.
type AuditTotals struct {
	Errors   int `json:"errors"`
	Warnings int `json:"warnings"`
}

// AuditSummary mirrors the sanitized JSON output of `lore docs check ... --json`.
type AuditSummary struct {
	OK        bool           `json:"ok"`
	TotalDocs int            `json:"totalDocs"`
	Findings  []AuditFinding `json:"findings"`
	Truncated bool           `json:"truncated"`
	Totals    AuditTotals    `json:"totals"`
}

// AuditLoader runs a read-only documentation audit without mutating disk.
type AuditLoader func() (AuditSummary, error)

type auditLoadedMsg struct {
	summary AuditSummary
	err     error
}

type auditState struct {
	loader       AuditLoader
	summary      AuditSummary
	loaded       bool
	hasAudit     bool
	showFindings bool
	table        table.Model
}

func newAuditState(theme Theme) auditState {
	return auditState{
		table: table.New(
			table.WithColumns(auditColumns(96)),
			table.WithFocused(true),
			table.WithHeight(15),
			table.WithStyles(theme.TableStyles()),
		),
	}
}

func auditColumns(totalWidth int) []table.Column {
	// Account for 1-char horizontal cell padding on both sides of 4 columns (8 chars total).
	usable := max(36, totalWidth-8)
	sevW := 5
	codeW := min(24, max(12, usable/4))
	remaining := max(14, usable-sevW-codeW)
	locW := max(10, (remaining*40)/100)
	msgW := max(8, remaining-locW)
	return []table.Column{
		{Title: "Sev", Width: sevW},
		{Title: "Location", Width: locW},
		{Title: "Code", Width: codeW},
		{Title: "Message", Width: msgW},
	}
}

// DecodeAuditJSON validates and decodes a bounded `lore docs check --json` payload.
func DecodeAuditJSON(raw []byte) (AuditSummary, error) {
	if len(raw) > maxAuditBytes {
		return AuditSummary{}, errors.New("audit payload exceeds 512 KiB limit")
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return AuditSummary{}, fmt.Errorf("invalid audit JSON: %w", err)
	}
	if _, ok := fields["ok"]; !ok {
		return AuditSummary{}, errors.New("audit JSON missing ok field")
	}
	if _, ok := fields["totals"]; !ok {
		return AuditSummary{}, errors.New("audit JSON missing totals field")
	}
	var summary AuditSummary
	if err := json.Unmarshal(raw, &summary); err != nil {
		return AuditSummary{}, fmt.Errorf("invalid audit JSON: %w", err)
	}
	if summary.TotalDocs < 0 || summary.Totals.Errors < 0 || summary.Totals.Warnings < 0 {
		return AuditSummary{}, errors.New("audit JSON has negative counts")
	}
	return summary, nil
}

// NewCLIAuditLoader returns a read-only loader backed by `lore docs check ... --json`.
// Returns nil when cliScript or selector is absent (standalone --config mode).
func NewCLIAuditLoader(nodeBin, cliScript, workspace, project, config, root string) AuditLoader {
	if cliScript == "" {
		return nil
	}
	var args []string
	switch {
	case workspace != "":
		args = []string{cliScript, "docs", "check", "--workspace", workspace, "--json"}
	case project != "":
		args = []string{cliScript, "docs", "check", "--project", project, "--json"}
	case config != "":
		args = []string{cliScript, "docs", "check", "--config", config}
		if root != "" {
			args = append(args, "--root", root)
		}
		args = append(args, "--json")
	default:
		return nil
	}
	if nodeBin == "" {
		nodeBin = "node"
	}

	return func() (AuditSummary, error) {
		ctx, cancel := context.WithTimeout(context.Background(), auditTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, nodeBin, args...)
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			return AuditSummary{}, err
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			return AuditSummary{}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(stdout, maxAuditBytes+1))
		waitErr := cmd.Wait()
		if readErr != nil {
			return AuditSummary{}, readErr
		}
		// `lore docs check --json` emits a completed sanitized JSON report on exit 1 audit errors.
		if len(bytes.TrimSpace(raw)) > 0 {
			if summary, err := DecodeAuditJSON(raw); err == nil {
				return summary, nil
			}
		}
		if waitErr != nil {
			msg := Sanitize(strings.TrimSpace(stderr.String()), false)
			if msg == "" {
				return AuditSummary{}, waitErr
			}
			return AuditSummary{}, errors.New(msg)
		}
		return DecodeAuditJSON(raw)
	}
}

func (m Model) loadAudit() tea.Cmd {
	if m.auditUI.loader == nil {
		return nil
	}
	loader := m.auditUI.loader
	return func() tea.Msg {
		summary, err := loader()
		return auditLoadedMsg{summary: summary, err: err}
	}
}

func (m *Model) populateAuditTable() {
	rows := make([]table.Row, 0, len(m.auditUI.summary.Findings))
	for _, f := range m.auditUI.summary.Findings {
		sev := "WARN"
		if f.Severity == "error" {
			sev = "FAIL"
		}
		loc := Sanitize(f.Path, false)
		if f.Line > 0 {
			loc = fmt.Sprintf("%s:%d", loc, f.Line)
		}
		rows = append(rows, table.Row{
			sev,
			loc,
			Sanitize(f.Code, false),
			Sanitize(f.Message, false),
		})
	}
	m.auditUI.table.SetRows(rows)
}

func (m Model) applyAuditLoaded(msg auditLoadedMsg) (tea.Model, tea.Cmd) {
	m.auditUI.loaded = true
	if msg.err != nil {
		return m, nil
	}
	m.auditUI.summary = msg.summary
	m.auditUI.hasAudit = true
	m.populateAuditTable()
	m.layout()
	return m, nil
}

func (m Model) renderAuditPill() string {
	if !m.auditUI.hasAudit {
		return ""
	}
	t := m.auditUI.summary.Totals
	label := fmt.Sprintf("audit: %d err · %d warn", t.Errors, t.Warnings)
	var pill string
	switch {
	case t.Errors > 0 || !m.auditUI.summary.OK:
		pill = m.theme.PillRose.Render(label)
	case t.Warnings > 0:
		pill = m.theme.PillAmber.Render(label)
	default:
		pill = m.theme.PillEmerald.Render(label)
	}
	hint := "d findings"
	if m.auditUI.showFindings {
		hint = "d categories · enter open"
	}
	return pill + " " + m.theme.Muted.Render(hint)
}

func (m Model) renderOverviewHealthStrip() string {
	var parts []string
	if diag := m.renderDiagnosticsStrip(); diag != "" {
		parts = append(parts, diag)
	}
	if audit := m.renderAuditPill(); audit != "" {
		parts = append(parts, audit)
	}
	return strings.Join(parts, " ")
}

func (m Model) handleAuditOverviewKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd, bool) {
	if m.mode != modeOverview {
		return m, nil, false
	}
	keyStr := msg.String()
	if keyStr == "d" {
		if !m.auditUI.hasAudit {
			m.statusNotice = "Docs audit unavailable (requires registered --workspace or --project)."
			return m, nil, true
		}
		m.auditUI.showFindings = !m.auditUI.showFindings
		return m, nil, true
	}
	if !m.auditUI.showFindings {
		return m, nil, false
	}
	switch keyStr {
	case "esc":
		m.auditUI.showFindings = false
		return m, nil, true
	case "enter":
		idx := m.auditUI.table.Cursor()
		if idx < 0 || idx >= len(m.auditUI.summary.Findings) {
			return m, nil, true
		}
		target := m.auditUI.summary.Findings[idx].Path
		m.mode = modeBrowse
		m.focus = paneReader
		for i, entry := range m.entries {
			if entry.Path == target {
				m.selected = i
				break
			}
		}
		return m, m.readPathCmd(target), true
	}
	var cmd tea.Cmd
	m.auditUI.table, cmd = m.auditUI.table.Update(msg)
	return m, cmd, true
}
