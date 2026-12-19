package ui

import (
	"image/color"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

type fakeService struct {
	describe     mcp.DescribeResult
	docs         []mcp.DocSummary
	contents     map[string]string
	prompts      []mcp.PromptInfo
	promptErr    error
	lastPrompt   string
	lastFocus    string
	promptBodies map[string]string
}

func (f *fakeService) Describe() (mcp.DescribeResult, error) { return f.describe, nil }

func (f *fakeService) List(category, _ string, _ int) (mcp.ListResult, error) {
	var out []mcp.DocSummary
	for _, d := range f.docs {
		if category == "" || d.Category == category {
			out = append(out, d)
		}
	}
	return mcp.ListResult{TotalMatched: len(out), Returned: len(out), Docs: out}, nil
}

func (f *fakeService) Search(query, category, _ string, _ int) (mcp.SearchResult, error) {
	var hits []mcp.SearchHit
	for _, d := range f.docs {
		if category != "" && d.Category != category {
			continue
		}
		if strings.Contains(strings.ToLower(d.Path+" "+d.Frontmatter.Title), strings.ToLower(query)) {
			hits = append(hits, mcp.SearchHit{
				Path:        d.Path,
				Category:    d.Category,
				Frontmatter: d.Frontmatter,
				Matches:     []mcp.SearchMatch{{LineNumber: 3, Line: "Synthetic match line"}},
			})
		}
	}
	return mcp.SearchResult{Query: query, TotalMatchedFiles: len(hits), Results: hits}, nil
}

func (f *fakeService) Read(path string) (mcp.ReadResult, error) {
	var doc mcp.DocSummary
	for _, d := range f.docs {
		if d.Path == path {
			doc = d
			break
		}
	}
	return mcp.ReadResult{
		Path:        path,
		Category:    doc.Category,
		Frontmatter: doc.Frontmatter,
		TotalLines:  3,
		Content:     f.contents[path],
	}, nil
}

func (f *fakeService) NextAdr() (mcp.NextAdrResult, error) { return f.describe.Adr.Next, nil }

func (f *fakeService) ListPrompts() (mcp.PromptListResult, error) {
	if f.promptErr != nil {
		return mcp.PromptListResult{}, f.promptErr
	}
	return mcp.PromptListResult{Prompts: f.prompts}, nil
}

func (f *fakeService) GetPrompt(name, focus string) (mcp.PromptGetResult, error) {
	if f.promptErr != nil {
		return mcp.PromptGetResult{}, f.promptErr
	}
	f.lastPrompt = name
	f.lastFocus = focus
	body := f.promptBodies[name]
	if body == "" {
		body = "# /" + name + "\n\nSynthetic skill prompt."
	}
	if focus != "" {
		body += "\n\n## Requested focus\n\n- " + focus
	}
	return mcp.PromptGetResult{
		Description: "Synthetic " + name,
		Messages: []mcp.PromptMessage{
			{Role: "user", Content: mcp.PromptMessageContent{Type: "text", Text: body}},
		},
	}, nil
}

func (f *fakeService) Close() error { return nil }

func sampleService() *fakeService {
	return &fakeService{
		describe: mcp.DescribeResult{
			ServerName: "lore",
			ReadOnly:   true,
			TotalDocs:  2,
			Categories: []mcp.CategoryInfo{
				{Name: "decisions", DocCount: 1},
				{Name: "root", DocCount: 1},
			},
			Adr: mcp.AdrInfo{
				Directory: "decisions",
				Next:      mcp.NextAdrResult{NextNumber: "0002"},
			},
		},
		docs: []mcp.DocSummary{
			{
				Path:        "decisions/0001-queue.md",
				Category:    "decisions",
				Frontmatter: mcp.Frontmatter{Title: "Queue", Status: "accepted"},
			},
			{
				Path:        "overview.md",
				Category:    "root",
				Frontmatter: mcp.Frontmatter{Title: "Overview", Status: "proposed"},
			},
		},
		contents: map[string]string{
			"decisions/0001-queue.md": "# Queue\n\nSynthetic decision.\n",
			"overview.md":             "# Overview\n\nSynthetic overview.\n",
		},
	}
}

func TestSanitizeStripsTerminalControls(t *testing.T) {
	got := Sanitize("hello\x1b[31mworld\u202E\nline2", false)
	if strings.Contains(got, "\x1b") || strings.Contains(got, "\u202E") || strings.Contains(got, "\n") {
		t.Fatalf("expected controls stripped, got %q", got)
	}
	multi := Sanitize("a\nb\tc\x1b", true)
	if !strings.Contains(multi, "\n") || !strings.Contains(multi, "\t") || strings.Contains(multi, "\x1b") {
		t.Fatalf("unexpected multiline sanitization: %q", multi)
	}
}

func TestModelLoadsCyclesCategorySwitchesThemeAndTogglesHelp(t *testing.T) {
	m := NewModelWithTheme(sampleService(), NewTheme(true, false))
	updated, cmd := m.Update(m.loadInitial()())
	m = updated.(Model)
	if len(m.entries) != 2 {
		t.Fatalf("expected 2 entries, got %d", len(m.entries))
	}
	if cmd != nil {
		updated, _ = m.Update(cmd())
		m = updated.(Model)
	}
	if m.currentDoc == nil || m.currentDoc.Path != "decisions/0001-queue.md" {
		t.Fatalf("expected first doc loaded, got %+v", m.currentDoc)
	}

	view := m.View()
	if !view.AltScreen || !strings.Contains(view.Content, "READ-ONLY") || !strings.Contains(view.Content, "Twilight") {
		t.Fatalf("expected Twilight READ-ONLY view, got alt=%v", view.AltScreen)
	}
	if !strings.Contains(view.Content, "accepted") {
		t.Fatal("expected frontmatter status pill in document metadata header")
	}

	// Toggle theme Twilight -> Paper
	updated, _ = m.Update(tea.KeyPressMsg{Code: 't', Text: "t"})
	m = updated.(Model)
	if m.theme.Palette.Dark || m.theme.Palette.Name != "Paper" {
		t.Fatalf("expected Paper light palette, got %+v", m.theme.Palette.Name)
	}

	// Adaptive BackgroundColorMsg back to dark
	updated, _ = m.Update(tea.BackgroundColorMsg{Color: color.RGBA{R: 16, G: 18, B: 28, A: 255}})
	m = updated.(Model)
	if !m.theme.Palette.Dark || m.theme.Palette.Name != "Twilight" {
		t.Fatalf("expected dark Twilight palette from BackgroundColorMsg, got %+v", m.theme.Palette.Name)
	}

	// Toggle full help with '?'
	updated, _ = m.Update(tea.KeyPressMsg{Code: '?', Text: "?"})
	m = updated.(Model)
	if !m.help.ShowAll {
		t.Fatal("expected full help enabled after '?'")
	}

	// Cycle category -> "decisions"
	updated, cmd = m.Update(tea.KeyPressMsg{Code: 'c', Text: "c"})
	m = updated.(Model)
	if cmd == nil {
		t.Fatal("expected fetch command after category cycle")
	}
	updated, _ = m.Update(m.fetchDocs("")())
	m = updated.(Model)
	if len(m.entries) != 1 || m.entries[0].Category != "decisions" {
		t.Fatalf("expected decisions filter, got %+v", m.entries)
	}
}

func TestNoColorThemeAvoidsAnsiColorCodes(t *testing.T) {
	m := NewModelWithTheme(sampleService(), NewTheme(true, true))
	updated, cmd := m.Update(m.loadInitial()())
	m = updated.(Model)
	if cmd != nil {
		updated, _ = m.Update(cmd())
		m = updated.(Model)
	}
	if !m.theme.Palette.NoColor {
		t.Fatal("expected NoColor palette")
	}
	if m.theme.StatusDot("accepted") != "•" {
		t.Fatalf("expected plain bullet under NO_COLOR, got %q", m.theme.StatusDot("accepted"))
	}
}
