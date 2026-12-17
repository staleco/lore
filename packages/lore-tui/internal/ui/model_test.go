package ui

import (
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

type fakeService struct {
	describe mcp.DescribeResult
	docs     []mcp.DocSummary
	contents map[string]string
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
			})
		}
	}
	return mcp.SearchResult{Query: query, TotalMatchedFiles: len(hits), Results: hits}, nil
}

func (f *fakeService) Read(path string) (mcp.ReadResult, error) {
	return mcp.ReadResult{Path: path, Content: f.contents[path]}, nil
}

func (f *fakeService) NextAdr() (mcp.NextAdrResult, error) { return f.describe.Adr.Next, nil }

func (f *fakeService) Close() error { return nil }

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

func TestModelLoadsCyclesCategoryAndReadsDocument(t *testing.T) {
	svc := &fakeService{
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
			{Path: "decisions/0001-queue.md", Category: "decisions", Frontmatter: mcp.Frontmatter{Title: "Queue"}},
			{Path: "overview.md", Category: "root", Frontmatter: mcp.Frontmatter{Title: "Overview"}},
		},
		contents: map[string]string{
			"decisions/0001-queue.md": "# Queue\n\nSynthetic decision.\n",
			"overview.md":             "# Overview\n\nSynthetic overview.\n",
		},
	}

	m := NewModel(svc)
	msg := m.Init()()
	updated, cmd := m.Update(msg)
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
	if !view.AltScreen || !strings.Contains(view.Content, "READ-ONLY") {
		t.Fatalf("expected altscreen READ-ONLY header, got alt=%v", view.AltScreen)
	}

	// Cycle category -> "decisions"
	updated, cmd = m.Update(tea.KeyPressMsg{Code: 'c', Text: "c"})
	m = updated.(Model)
	if cmd == nil {
		t.Fatal("expected fetch command after category cycle")
	}
	updated, _ = m.Update(cmd())
	m = updated.(Model)
	if len(m.entries) != 1 || m.entries[0].Category != "decisions" {
		t.Fatalf("expected decisions filter, got %+v", m.entries)
	}
}
