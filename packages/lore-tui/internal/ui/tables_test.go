package ui

import (
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

func richTableService() *fakeService {
	return &fakeService{
		describe: mcp.DescribeResult{
			ServerName:    "lore",
			ServerVersion: "0.0.0",
			ReadOnly:      true,
			TotalDocs:     3,
			Categories: []mcp.CategoryInfo{
				{Name: "decisions", DocCount: 2, Description: "Accepted and proposed ADRs\x1b[31m!"},
				{Name: "guides", DocCount: 1, Description: "Developer guides"},
			},
			Adr: mcp.AdrInfo{
				Directory: "decisions",
				Digits:    4,
				Next: mcp.NextAdrResult{
					NextNumber:          "0003",
					SuggestedPathPrefix: "decisions/0003-",
				},
			},
		},
		docs: []mcp.DocSummary{
			{
				Path:     "decisions/0001-local-first.md",
				Category: "decisions",
				Frontmatter: mcp.Frontmatter{
					Number: "0001",
					Title:  "Local first\x1b[32m",
					Status: "accepted",
					Date:   "2026-01-12",
				},
			},
			{
				Path:     "decisions/0002-explicit-bindings.md",
				Category: "decisions",
				Frontmatter: mcp.Frontmatter{
					Title:  "Explicit bindings",
					Status: "proposed",
					Date:   "2026-02-04",
				},
			},
			{
				Path:     "guides/quickstart.md",
				Category: "guides",
				Frontmatter: mcp.Frontmatter{
					Title:  "Quickstart",
					Status: "accepted",
				},
			},
		},
		contents: map[string]string{
			"decisions/0001-local-first.md":       "# Local first\n\nSynthetic ADR 1.\n",
			"decisions/0002-explicit-bindings.md": "# Explicit bindings\n\nSynthetic ADR 2.\n",
			"guides/quickstart.md":                "# Quickstart\n\nSynthetic guide.\n",
		},
	}
}

func loadModel(t *testing.T, svc mcp.Service, theme Theme) Model {
	t.Helper()
	m := NewModelWithTheme(svc, theme)
	updated, cmd := m.Update(m.loadInitial()())
	m = updated.(Model)
	if cmd != nil {
		updated, _ = m.Update(cmd())
		m = updated.(Model)
	}
	return m
}

func TestAdrTableViewLoadsSanitizesAndOpensSelectedAdr(t *testing.T) {
	m := loadModel(t, richTableService(), NewTheme(true, false))

	// Switch to ADR table with '2'
	updated, cmd := m.Update(tea.KeyPressMsg{Code: '2', Text: "2"})
	m = updated.(Model)
	if m.mode != modeAdrTable {
		t.Fatalf("expected modeAdrTable, got %v", m.mode)
	}
	if cmd == nil {
		t.Fatal("expected loadAdrs command on first open")
	}
	updated, _ = m.Update(m.loadAdrs()())
	m = updated.(Model)
	if len(m.adrDocs) != 2 {
		t.Fatalf("expected 2 ADRs, got %d", len(m.adrDocs))
	}
	rows := m.adrTable.Rows()
	if len(rows) != 2 {
		t.Fatalf("expected 2 ADR table rows, got %d", len(rows))
	}
	if rows[0][0] != "0001" || strings.Contains(rows[0][3], "\x1b") {
		t.Fatalf("expected sanitized ADR row 0, got %#v", rows[0])
	}
	if rows[1][0] != "0002" {
		t.Fatalf("expected filename fallback ADR number 0002, got %q", rows[1][0])
	}

	view := m.View().Content
	if !strings.Contains(view, "ADRs (2)") || !strings.Contains(view, "next: 0003") {
		t.Fatalf("expected ADR summary metadata in view, got:\n%s", view)
	}

	// Move down to second ADR and press Enter to open it in reader pane
	updated, _ = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = updated.(Model)
	updated, cmd = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = updated.(Model)
	if m.mode != modeBrowse || m.focus != paneReader {
		t.Fatalf("expected modeBrowse + paneReader after Enter, got mode=%v focus=%v", m.mode, m.focus)
	}
	if cmd == nil {
		t.Fatal("expected read command for selected ADR")
	}
	updated, _ = m.Update(cmd())
	m = updated.(Model)
	if m.currentDoc == nil || m.currentDoc.Path != "decisions/0002-explicit-bindings.md" {
		t.Fatalf("expected ADR 0002 opened, got %+v", m.currentDoc)
	}
}

func TestOverviewTableViewSanitizesAndDrillsIntoCategory(t *testing.T) {
	m := loadModel(t, richTableService(), NewTheme(true, false))

	// Switch to Project Overview with '3'
	updated, _ := m.Update(tea.KeyPressMsg{Code: '3', Text: "3"})
	m = updated.(Model)
	if m.mode != modeOverview {
		t.Fatalf("expected modeOverview, got %v", m.mode)
	}
	rows := m.overviewTable.Rows()
	if len(rows) != 2 {
		t.Fatalf("expected 2 category rows, got %d", len(rows))
	}
	if rows[0][0] != "decisions" || rows[0][1] != "2" || strings.Contains(rows[0][2], "\x1b") {
		t.Fatalf("unexpected sanitized overview row 0: %#v", rows[0])
	}

	view := m.View().Content
	if !strings.Contains(view, "Project Overview") || !strings.Contains(view, "3 docs") {
		t.Fatalf("expected overview header in view, got:\n%s", view)
	}

	// Move down to "guides" and press Enter to filter Docs browse
	updated, _ = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = updated.(Model)
	updated, cmd := m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = updated.(Model)
	if m.mode != modeBrowse || m.activeCategory() != "guides" {
		t.Fatalf("expected browse filtered to guides, got mode=%v cat=%q", m.mode, m.activeCategory())
	}
	if cmd == nil {
		t.Fatal("expected fetchDocs command after selecting category")
	}
	updated, _ = m.Update(m.fetchDocs("")())
	m = updated.(Model)
	if len(m.entries) != 1 || m.entries[0].Path != "guides/quickstart.md" {
		t.Fatalf("expected guides docs loaded, got %+v", m.entries)
	}
}

func TestTablesSupportEscThemeNoColorAndNarrowResize(t *testing.T) {
	m := loadModel(t, richTableService(), NewTheme(true, true))
	updated, _ := m.Update(tea.WindowSizeMsg{Width: 40, Height: 12})
	m = updated.(Model)

	updated, _ = m.Update(tea.KeyPressMsg{Code: '3', Text: "3"})
	m = updated.(Model)
	if m.View().Content == "" {
		t.Fatal("expected non-empty overview table view on narrow NO_COLOR terminal")
	}

	updated, _ = m.Update(tea.KeyPressMsg{Code: 't', Text: "t"})
	m = updated.(Model)
	if m.theme.Palette.Dark {
		t.Fatal("expected theme toggle to Paper while in table mode")
	}

	updated, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = updated.(Model)
	if m.mode != modeBrowse {
		t.Fatalf("expected Esc to return to modeBrowse, got %v", m.mode)
	}
}
