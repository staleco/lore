package ui

import (
	"fmt"
	"math"
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/glamour/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

func (m Model) loadInitial() tea.Cmd {
	return func() tea.Msg {
		desc, err := m.svc.Describe()
		if err != nil {
			return loadedMsg{err: err}
		}
		list, err := m.svc.List("", "", defaultListLimit)
		return loadedMsg{describe: desc, list: list, err: err}
	}
}

func (m Model) activeCategory() string {
	if m.adrOnly && m.describe.Adr.Directory != "" {
		return m.describe.Adr.Directory
	}
	if m.categoryIndex >= 0 && m.categoryIndex < len(m.categories) {
		return m.categories[m.categoryIndex]
	}
	return ""
}

func (m Model) fetchDocs(query string) tea.Cmd {
	category := m.activeCategory()
	trimmed := strings.TrimSpace(query)
	return func() tea.Msg {
		if trimmed != "" {
			res, err := m.svc.Search(trimmed, category, "", defaultListLimit)
			if err != nil {
				return docsLoadedMsg{err: err, query: trimmed}
			}
			entries := make([]listEntry, 0, len(res.Results))
			for _, hit := range res.Results {
				entry := listEntry{
					Path:     Sanitize(hit.Path, false),
					Title:    Sanitize(hit.Frontmatter.Title, false),
					Status:   Sanitize(hit.Frontmatter.Status, false),
					Category: Sanitize(hit.Category, false),
				}
				if len(hit.Matches) > 0 {
					entry.MatchLine = hit.Matches[0].LineNumber
					entry.MatchSample = Sanitize(hit.Matches[0].Line, false)
				}
				entries = append(entries, entry)
			}
			return docsLoadedMsg{entries: entries, total: res.TotalMatchedFiles, query: trimmed}
		}
		res, err := m.svc.List(category, "", defaultListLimit)
		if err != nil {
			return docsLoadedMsg{err: err}
		}
		return docsLoadedMsg{entries: docsToEntries(res.Docs), total: res.TotalMatched}
	}
}

func docsToEntries(docs []mcp.DocSummary) []listEntry {
	entries := make([]listEntry, 0, len(docs))
	for _, d := range docs {
		entries = append(entries, listEntry{
			Path:     Sanitize(d.Path, false),
			Title:    Sanitize(d.Frontmatter.Title, false),
			Status:   Sanitize(d.Frontmatter.Status, false),
			Category: Sanitize(d.Category, false),
		})
	}
	return entries
}

func (m Model) readSelected() tea.Cmd {
	if m.selected < 0 || m.selected >= len(m.entries) {
		return nil
	}
	path := m.entries[m.selected].Path
	return func() tea.Msg {
		doc, err := m.svc.Read(path)
		return docReadMsg{doc: doc, err: err}
	}
}

func (m *Model) renderMarkdown(safe string, viewportWidth int) string {
	wrap := max(20, viewportWidth-2)
	if r, err := glamour.NewTermRenderer(
		glamour.WithStyles(m.theme.GlamourStyle()),
		glamour.WithWordWrap(wrap),
	); err == nil {
		if out, rerr := r.Render(safe); rerr == nil {
			return out
		}
	}
	return safe
}

func (m *Model) renderDocContent(doc mcp.ReadResult) {
	safe := Sanitize(doc.Content, true)
	m.viewport.SetContent(m.renderMarkdown(safe, m.viewport.Width()))
	m.viewport.GotoTop()
}

func (m Model) handleSearchKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.searchInput.Blur()
		m.focus = paneList
		if m.activeQuery != "" {
			m.searchInput.SetValue("")
			m.loading = true
			return m, tea.Batch(m.fetchDocs(""), m.spinner.Tick)
		}
		return m, nil
	case "enter":
		m.searchInput.Blur()
		m.focus = paneList
		m.loading = true
		return m, tea.Batch(m.fetchDocs(m.searchInput.Value()), m.spinner.Tick)
	}
	var cmd tea.Cmd
	m.searchInput, cmd = m.searchInput.Update(msg)
	return m, cmd
}

func (m Model) handleBrowseKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "tab":
		if m.focus == paneList {
			m.focus = paneReader
		} else {
			m.focus = paneList
		}
		return m, nil
	case "c":
		m.adrOnly = false
		if len(m.categories) > 0 {
			m.categoryIndex = (m.categoryIndex + 1) % len(m.categories)
		}
		m.loading = true
		return m, tea.Batch(m.fetchDocs(m.activeQuery), m.spinner.Tick)
	case "a":
		m.adrOnly = !m.adrOnly
		m.loading = true
		return m, tea.Batch(m.fetchDocs(m.activeQuery), m.spinner.Tick)
	}

	if m.focus == paneReader {
		var cmd tea.Cmd
		m.viewport, cmd = m.viewport.Update(msg)
		return m, cmd
	}

	switch msg.String() {
	case "j", "down":
		if m.selected < len(m.entries)-1 {
			m.selected++
			return m, m.readSelected()
		}
	case "k", "up":
		if m.selected > 0 {
			m.selected--
			return m, m.readSelected()
		}
	case "enter":
		m.focus = paneReader
		return m, m.readSelected()
	}
	return m, nil
}

func (m Model) renderHeader() string {
	parts := []string{
		m.theme.Brand.Render("LORE"),
		m.theme.ReadOnly.Render("READ-ONLY"),
		m.renderViewTabs(),
	}
	name := "lore"
	if m.hasDescribe && m.describe.ServerName != "" {
		name = Sanitize(m.describe.ServerName, false)
	}
	parts = append(parts, m.theme.PillCobalt.Render(fmt.Sprintf("%s · %d docs", name, m.totalMatched)))
	filter := "all"
	if cat := m.activeCategory(); cat != "" {
		filter = Sanitize(cat, false)
	}
	parts = append(parts, m.theme.PillIris.Render("category: "+filter))
	if m.hasDescribe && m.describe.Adr.Next.NextNumber != "" {
		parts = append(parts, m.theme.PillMuted.Render("next ADR: "+Sanitize(m.describe.Adr.Next.NextNumber, false)))
	}
	parts = append(parts, m.theme.PillMuted.Render(m.theme.Palette.Name))
	if m.loading {
		parts = append(parts, m.spinner.View())
	}
	return strings.Join(parts, " ")
}

func truncate(s string, maxWidth int) string {
	if maxWidth <= 3 || len(s) <= maxWidth {
		return s
	}
	return s[:maxWidth-3] + "..."
}

func (m Model) renderListPane(width, height int) string {
	var b strings.Builder
	b.WriteString(m.searchInput.View())
	b.WriteString("\n")
	if m.activeQuery != "" {
		b.WriteString(m.theme.Muted.Render(fmt.Sprintf("Search: %q (%d)", Sanitize(m.activeQuery, false), m.totalMatched)))
	} else {
		b.WriteString(m.theme.Divider.Render(strings.Repeat("─", max(1, width-2))))
	}
	b.WriteString("\n")

	innerW := max(8, width-2)
	rowLines := 1
	if m.activeQuery != "" {
		rowLines = 2
	}
	visibleEntries := max(1, (height-3)/rowLines)
	start := 0
	if m.selected >= visibleEntries {
		start = m.selected - visibleEntries + 1
	}
	end := min(len(m.entries), start+visibleEntries)
	for i := start; i < end; i++ {
		e := m.entries[i]
		label := e.Path
		if e.Title != "" {
			label = fmt.Sprintf("%s — %s", e.Path, e.Title)
		}
		line := fmt.Sprintf("%s %s", m.theme.StatusDot(e.Status), truncate(label, innerW-2))
		if i == m.selected {
			b.WriteString(m.theme.SelectedRow.Width(innerW).Render("▸ " + truncate(label, innerW-2)))
		} else {
			b.WriteString(m.theme.RowPath.Render(line))
		}
		b.WriteString("\n")
		if m.activeQuery != "" {
			sample := "path match"
			if e.MatchSample != "" {
				sample = fmt.Sprintf("L%d: %s", e.MatchLine, e.MatchSample)
			}
			b.WriteString(m.theme.Snippet.Render("  " + truncate(sample, innerW-2)))
			b.WriteString("\n")
		}
	}
	if len(m.entries) == 0 && !m.loading {
		b.WriteString(m.theme.Muted.Render("No documents matched."))
	}
	style := m.theme.Pane
	if m.focus == paneList || m.focus == paneSearch {
		style = m.theme.ActivePane
	}
	return style.Width(width).Height(height).Render(b.String())
}

func (m Model) renderDocMeta(width int) string {
	if m.currentDoc == nil {
		return m.theme.Muted.Render("Select a document to read.")
	}
	doc := m.currentDoc
	title := Sanitize(doc.Frontmatter.Title, false)
	if title == "" {
		title = Sanitize(doc.Path, false)
	}
	pct := int(math.Round(m.viewport.ScrollPercent() * 100))
	top := m.theme.DocTitle.Render(truncate(title, max(12, width-4)))
	metaParts := []string{
		m.theme.PillCobalt.Render(Sanitize(doc.Path, false)),
		m.theme.PillIris.Render(Sanitize(doc.Category, false)),
	}
	if pill := m.theme.StatusPill(doc.Frontmatter.Status); pill != "" {
		metaParts = append(metaParts, pill)
	}
	metaParts = append(metaParts, m.theme.Muted.Render(fmt.Sprintf("%d lines · %d%%", doc.TotalLines, pct)))
	divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))
	return strings.Join([]string{top, strings.Join(metaParts, " "), divider}, "\n")
}

func (m Model) renderReaderPane(width, height int) string {
	content := m.renderDocMeta(width) + "\n" + m.viewport.View()
	style := m.theme.Pane
	if m.focus == paneReader {
		style = m.theme.ActivePane
	}
	return style.Width(width).Height(height).Render(content)
}
