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
	diagnosticsTimeout  = 10 * time.Second
	maxDiagnosticsBytes = 128 * 1024
)

// DiagnosticRegistry mirrors the sanitized registry block in ADR 0019 JSON output.
type DiagnosticRegistry struct {
	ID      string `json:"id,omitempty"`
	State   string `json:"state"`
	Mode    string `json:"mode,omitempty"`
	Problem string `json:"problem,omitempty"`
}

// DiagnosticProbe mirrors the sanitized probe block in ADR 0019 JSON output.
type DiagnosticProbe struct {
	State    string `json:"state"`
	Version  string `json:"version,omitempty"`
	Protocol string `json:"protocol,omitempty"`
	Mode     string `json:"mode,omitempty"`
	Tools    int    `json:"tools,omitempty"`
}

// DiagnosticTotals mirrors the doctor check counts in ADR 0019 JSON output.
type DiagnosticTotals struct {
	Pass int `json:"PASS"`
	Warn int `json:"WARN"`
	Fail int `json:"FAIL"`
}

// DiagnosticSummary mirrors the sanitized JSON output of `lore status --json` or `lore doctor --json`.
type DiagnosticSummary struct {
	Command   string              `json:"command"`
	OK        bool                `json:"ok"`
	Binding   string              `json:"binding"`
	Registry  *DiagnosticRegistry `json:"registry"`
	Probe     DiagnosticProbe     `json:"probe"`
	Agreement string              `json:"agreement"`
	Totals    *DiagnosticTotals   `json:"totals,omitempty"`
}

// DiagnosticsLoader fetches a read-only sanitized diagnostic summary without mutating disk.
type DiagnosticsLoader func() (DiagnosticSummary, error)

type diagnosticsLoadedMsg struct {
	summary DiagnosticSummary
	err     error
}

// DecodeDiagnosticJSON validates and decodes a bounded ADR 0019 diagnostic JSON payload.
func DecodeDiagnosticJSON(raw []byte) (DiagnosticSummary, error) {
	if len(raw) > maxDiagnosticsBytes {
		return DiagnosticSummary{}, errors.New("diagnostics payload exceeds 128 KiB limit")
	}
	var summary DiagnosticSummary
	if err := json.Unmarshal(raw, &summary); err != nil {
		return DiagnosticSummary{}, fmt.Errorf("invalid diagnostics JSON: %w", err)
	}
	if summary.Command != "status" && summary.Command != "doctor" {
		return DiagnosticSummary{}, errors.New("diagnostics JSON missing valid command")
	}
	if strings.TrimSpace(summary.Binding) == "" {
		return DiagnosticSummary{}, errors.New("diagnostics JSON missing binding")
	}
	return summary, nil
}

// NewCLIDiagnosticsLoader returns a read-only loader backed by ADR 0019 `doctor --json` or `status --json`.
// Returns nil when cliScript or selector is absent (standalone --config mode).
func NewCLIDiagnosticsLoader(nodeBin, cliScript, workspace, project, config, root string) DiagnosticsLoader {
	if cliScript == "" {
		return nil
	}
	var args []string
	switch {
	case config != "":
		args = []string{cliScript, "doctor", "--config", config}
		if root != "" {
			args = append(args, "--root", root)
		}
		args = append(args, "--json")
	case workspace != "":
		args = []string{cliScript, "status", "--workspace", workspace, "--json"}
	case project != "":
		args = []string{cliScript, "status", "--project", project, "--json"}
	default:
		return nil
	}
	if nodeBin == "" {
		nodeBin = "node"
	}

	return func() (DiagnosticSummary, error) {
		ctx, cancel := context.WithTimeout(context.Background(), diagnosticsTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, nodeBin, args...)
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			return DiagnosticSummary{}, err
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			return DiagnosticSummary{}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(stdout, maxDiagnosticsBytes+1))
		waitErr := cmd.Wait()
		if readErr != nil {
			return DiagnosticSummary{}, readErr
		}
		// ADR 0019 emits a completed sanitized JSON report on stdout for exit 1 failed checks.
		if len(bytes.TrimSpace(raw)) > 0 {
			if summary, err := DecodeDiagnosticJSON(raw); err == nil {
				return summary, nil
			}
		}
		if waitErr != nil {
			msg := Sanitize(strings.TrimSpace(stderr.String()), false)
			if msg == "" {
				return DiagnosticSummary{}, waitErr
			}
			return DiagnosticSummary{}, errors.New(msg)
		}
		return DecodeDiagnosticJSON(raw)
	}
}

func (m Model) loadDiagnostics() tea.Cmd {
	if m.diagnosticsLoader == nil {
		return nil
	}
	loader := m.diagnosticsLoader
	return func() tea.Msg {
		summary, err := loader()
		return diagnosticsLoadedMsg{summary: summary, err: err}
	}
}

func (m Model) applyDiagnosticsLoaded(msg diagnosticsLoadedMsg) (tea.Model, tea.Cmd) {
	m.diagnosticsLoaded = true
	if msg.err != nil {
		return m, nil
	}
	m.diagnostics = msg.summary
	m.hasDiagnostics = true
	m.layout()
	return m, nil
}

func (m Model) renderDiagnosticsStrip() string {
	if !m.hasDiagnostics {
		return ""
	}
	d := m.diagnostics
	var parts []string
	if d.Totals != nil {
		label := fmt.Sprintf("doctor: %d PASS · %d WARN · %d FAIL", d.Totals.Pass, d.Totals.Warn, d.Totals.Fail)
		switch {
		case d.Totals.Fail > 0 || !d.OK:
			parts = append(parts, m.theme.PillRose.Render(label))
		case d.Totals.Warn > 0:
			parts = append(parts, m.theme.PillAmber.Render(label))
		default:
			parts = append(parts, m.theme.PillEmerald.Render(label))
		}
	} else if d.OK {
		parts = append(parts, m.theme.PillEmerald.Render("health: OK"))
	} else {
		parts = append(parts, m.theme.PillRose.Render("health: FAIL"))
	}

	parts = append(parts, m.theme.PillMuted.Render("binding: "+Sanitize(d.Binding, false)))
	if probeState := Sanitize(d.Probe.State, false); probeState != "" {
		probeLabel := "probe: " + probeState
		if agr := Sanitize(d.Agreement, false); agr != "" && agr != "unknown" {
			probeLabel += " (" + agr + ")"
		}
		parts = append(parts, m.theme.PillCobalt.Render(probeLabel))
	}
	if d.Registry != nil && d.Registry.State == "verified" && d.Registry.ID != "" {
		regLabel := Sanitize(d.Registry.ID, false)
		if mode := Sanitize(d.Registry.Mode, false); mode != "" {
			regLabel += " · " + mode
		}
		parts = append(parts, m.theme.PillIris.Render("registry: "+regLabel))
	}
	return strings.Join(parts, " ")
}
