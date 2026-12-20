package ui

import (
	"fmt"
	"path"
	"strings"

	"charm.land/bubbles/v2/table"
	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

type viewMode int

const (
	modeBrowse viewMode = iota
	modeAdrTable
	modeOverview
	modeSkills
)

type adrLoadedMsg struct {
	docs  []mcp.DocSummary
	total int
	err   error
}

func newAdrTable(theme Theme) table.Model {
	return table.New(
		table.WithColumns(adrColumns(96)),
		table.WithFocused(true),
		table.WithHeight(16),
		table.WithStyles(theme.TableStyles()),
	)
}

func newOverviewTable(theme Theme) table.Model {
	return table.New(
		table.WithColumns(overviewColumns(96)),
		table.WithFocused(true),
		table.WithHeight(16),
		table.WithStyles(theme.TableStyles()),
	)
}

func adrColumns(totalWidth int) []table.Column {
	// Account for 1-char horizontal cell padding on both sides of 5 columns (10 chars total).
	usable := max(36, totalWidth-10)
	numW := 6
	statusW := 11
	dateW := 11
	remaining := max(12, usable-numW-statusW-dateW)
	titleW := max(8, (remaining*55)/100)
	pathW := max(8, remaining-titleW)
	return []table.Column{
		{Title: "#", Width: numW},
		{Title: "Status", Width: statusW},
		{Title: "Date", Width: dateW},
		{Title: "Title", Width: titleW},
		{Title: "Path", Width: pathW},
	}
}

func overviewColumns(totalWidth int) []table.Column {
	// Account for 1-char horizontal cell padding on both sides of 3 columns (6 chars total).
	usable := max(30, totalWidth-6)
	catW := min(24, max(12, usable/4))
	countW := 6
	descW := max(12, usable-catW-countW)
	return []table.Column{
		{Title: "Category", Width: catW},
		{Title: "Docs", Width: countW},
		{Title: "Description", Width: descW},
	}
}

func adrNumber(doc mcp.DocSummary) string {
	if num := Sanitize(doc.Frontmatter.Number, false); num != "" {
		return num
	}
	base := path.Base(Sanitize(doc.Path, false))
	var digits strings.Builder
	for _, r := range base {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
			continue
		}
		break
	}
	if digits.Len() > 0 {
		return digits.String()
	}
	return "-"
}

func (m Model) loadAdrs() tea.Cmd {
	dir := m.describe.Adr.Directory
	if dir == "" {
		return func() tea.Msg { return adrLoadedMsg{} }
	}
	return func() tea.Msg {
		res, err := m.svc.List(dir, "", defaultListLimit)
		if err != nil {
			return adrLoadedMsg{err: err}
		}
		return adrLoadedMsg{docs: res.Docs, total: res.TotalMatched}
	}
}

func (m *Model) syncTablesLayout(innerWidth, bodyHeight int) {
	tableH := max(4, bodyHeight-5)
	m.adrTable.SetColumns(adrColumns(innerWidth))
	m.adrTable.SetWidth(innerWidth)
	m.adrTable.SetHeight(tableH)
	m.adrTable.SetStyles(m.theme.TableStyles())

	overviewH := tableH
	if m.hasDiagnostics || m.auditUI.hasAudit {
		overviewH = max(3, tableH-1)
	}
	m.overviewTable.SetColumns(overviewColumns(innerWidth))
	m.overviewTable.SetWidth(innerWidth)
	m.overviewTable.SetHeight(overviewH)
	m.overviewTable.SetStyles(m.theme.TableStyles())

	m.auditUI.table.SetColumns(auditColumns(innerWidth))
	m.auditUI.table.SetWidth(innerWidth)
	m.auditUI.table.SetHeight(overviewH)
	m.auditUI.table.SetStyles(m.theme.TableStyles())
}

func (m *Model) populateAdrTable() {
	rows := make([]table.Row, 0, len(m.adrDocs))
	for _, doc := range m.adrDocs {
		status := Sanitize(doc.Frontmatter.Status, false)
		if status == "" {
			status = "-"
		}
		date := Sanitize(doc.Frontmatter.Date, false)
		if date == "" {
			date = "-"
		}
		title := Sanitize(doc.Frontmatter.Title, false)
		if title == "" {
			title = Sanitize(doc.Path, false)
		}
		rows = append(rows, table.Row{
			adrNumber(doc),
			status,
			date,
			title,
			Sanitize(doc.Path, false),
		})
	}
	m.adrTable.SetRows(rows)
}

func (m *Model) populateOverviewTable() {
	rows := make([]table.Row, 0, len(m.describe.Categories))
	for _, cat := range m.describe.Categories {
		desc := Sanitize(cat.Description, false)
		if desc == "" {
			desc = "-"
		}
		rows = append(rows, table.Row{
			Sanitize(cat.Name, false),
			fmt.Sprintf("%d", cat.DocCount),
			desc,
		})
	}
	m.overviewTable.SetRows(rows)
}

func (m Model) readPathCmd(docPath string) tea.Cmd {
	return func() tea.Msg {
		doc, err := m.svc.Read(docPath)
		return docReadMsg{doc: doc, err: err}
	}
}

func (m Model) handleTableKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	if next, cmd, handled := m.handleAuditOverviewKey(msg); handled {
		return next, cmd
	}
	if m.mode == modeAdrTable && m.adrTemplateUI.preview != nil {
		switch msg.String() {
		case "esc":
			m.adrTemplateUI.preview = nil
			return m, nil
		case "n":
			return m.openAdrTemplatePrompt()
		}
		var cmd tea.Cmd
		m.adrTemplateUI.viewport, cmd = m.adrTemplateUI.viewport.Update(msg)
		return m, cmd
	}
	switch msg.String() {
	case "n":
		if m.mode == modeAdrTable {
			return m.openAdrTemplatePrompt()
		}
	case "esc":
		m.mode = modeBrowse
		m.focus = paneList
		return m, nil
	case "enter":
		if m.mode == modeAdrTable {
			idx := m.adrTable.Cursor()
			if idx < 0 || idx >= len(m.adrDocs) {
				return m, nil
			}
			target := m.adrDocs[idx].Path
			m.mode = modeBrowse
			m.focus = paneReader
			for i, entry := range m.entries {
				if entry.Path == target {
					m.selected = i
					break
				}
			}
			return m, m.readPathCmd(target)
		}
		if m.mode == modeOverview {
			idx := m.overviewTable.Cursor()
			if idx < 0 || idx >= len(m.describe.Categories) {
				return m, nil
			}
			targetCat := m.describe.Categories[idx].Name
			m.mode = modeBrowse
			m.focus = paneList
			m.adrOnly = false
			m.activeQuery = ""
			m.searchInput.SetValue("")
			for i, name := range m.categories {
				if name == targetCat {
					m.categoryIndex = i
					break
				}
			}
			m.loading = true
			return m, tea.Batch(m.fetchDocs(""), m.spinner.Tick)
		}
	}

	var cmd tea.Cmd
	if m.mode == modeAdrTable {
		m.adrTable, cmd = m.adrTable.Update(msg)
		return m, cmd
	}
	m.overviewTable, cmd = m.overviewTable.Update(msg)
	return m, cmd
}

func (m Model) renderViewTabs() string {
	tabs := []struct {
		mode  viewMode
		label string
	}{
		{modeBrowse, "1 Docs"},
		{modeAdrTable, "2 ADRs"},
		{modeOverview, "3 Overview"},
		{modeSkills, "4 Skills"},
	}
	parts := make([]string, 0, len(tabs))
	for _, tab := range tabs {
		if m.mode == tab.mode {
			parts = append(parts, m.theme.PillCobalt.Render(tab.label))
		} else {
			parts = append(parts, m.theme.PillMuted.Render(tab.label))
		}
	}
	return strings.Join(parts, " ")
}

func (m Model) renderAdrTablePane(width, height int) string {
	dir := Sanitize(m.describe.Adr.Directory, false)
	if dir == "" {
		dir = "decisions"
	}
	bucket := "flat"
	if m.describe.Adr.BucketSize != nil && *m.describe.Adr.BucketSize > 0 {
		bucket = fmt.Sprintf("bucket %d", *m.describe.Adr.BucketSize)
	}
	meta := []string{
		m.theme.DocTitle.Render(fmt.Sprintf("ADRs (%d)", m.adrTotal)),
		m.theme.PillIris.Render(dir),
		m.theme.PillMuted.Render(bucket),
	}
	if next := Sanitize(m.describe.Adr.Next.NextNumber, false); next != "" {
		meta = append(meta, m.theme.PillEmerald.Render("next: "+next))
	}
	if prefix := Sanitize(m.describe.Adr.Next.SuggestedPathPrefix, false); prefix != "" {
		meta = append(meta, m.theme.Muted.Render(prefix))
	}
	if m.adrTemplateUI.preview != nil {
		meta = append(meta,
			m.theme.PillCobalt.Render(Sanitize(m.adrTemplateUI.preview.SuggestedPath, false)),
			m.theme.Muted.Render("Esc back · n new"),
		)
		divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))
		content := strings.Join([]string{strings.Join(meta, " "), divider, m.adrTemplateUI.viewport.View()}, "\n")
		return m.theme.ActivePane.Width(width).Height(height).Render(content)
	}
	if m.adrTemplateLoader != nil && !m.adrTemplateUI.editing {
		meta = append(meta, m.theme.Muted.Render("n template"))
	}
	divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))

	body := m.adrTable.View()
	if len(m.adrDocs) == 0 && !m.loading {
		body = m.theme.Muted.Render("No Architecture Decision Records found.")
	}
	lines := []string{strings.Join(meta, " "), divider}
	if m.adrTemplateUI.editing {
		lines = append(lines, m.adrTemplateUI.input.View(), divider)
	}
	lines = append(lines, body)
	content := strings.Join(lines, "\n")
	return m.theme.ActivePane.Width(width).Height(height).Render(content)
}

func (m Model) renderOverviewPane(width, height int) string {
	name := "lore"
	if m.hasDescribe && m.describe.ServerName != "" {
		name = Sanitize(m.describe.ServerName, false)
	}
	version := Sanitize(m.describe.ServerVersion, false)
	title := name
	if version != "" {
		title = fmt.Sprintf("%s v%s", name, version)
	}
	meta := []string{
		m.theme.DocTitle.Render("Project Overview"),
		m.theme.PillCobalt.Render(title),
		m.theme.PillEmerald.Render(fmt.Sprintf("%d docs", m.describe.TotalDocs)),
		m.theme.PillIris.Render(fmt.Sprintf("%d categories", len(m.describe.Categories))),
	}
	if next := Sanitize(m.describe.Adr.Next.NextNumber, false); next != "" {
		meta = append(meta, m.theme.PillMuted.Render("next ADR: "+next))
	}
	divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))

	body := m.overviewTable.View()
	if m.auditUI.showFindings {
		if len(m.auditUI.summary.Findings) == 0 {
			body = m.theme.Muted.Render("Docs audit clean — 0 findings.")
		} else {
			body = m.auditUI.table.View()
		}
	} else if len(m.describe.Categories) == 0 && !m.loading {
		body = m.theme.Muted.Render("No categories reported by server.")
	}
	lines := []string{strings.Join(meta, " ")}
	if strip := m.renderOverviewHealthStrip(); strip != "" {
		lines = append(lines, strip)
	}
	lines = append(lines, divider, body)
	content := strings.Join(lines, "\n")
	return m.theme.ActivePane.Width(width).Height(height).Render(content)
}
