package ui

import (
	"fmt"
	"strings"

	"charm.land/bubbles/v2/textinput"
	"charm.land/bubbles/v2/viewport"
	tea "charm.land/bubbletea/v2"
	"charm.land/glamour/v2"
	"charm.land/lipgloss/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

type focusPane int

const (
	paneList focusPane = iota
	paneReader
	paneSearch
)

const defaultListLimit = 100

type listEntry struct {
	Path        string
	Title       string
	Status      string
	Category    string
	MatchLine   int
	MatchSample string
}

type loadedMsg struct {
	describe mcp.DescribeResult
	list     mcp.ListResult
	err      error
}

type docsLoadedMsg struct {
	entries []listEntry
	total   int
	query   string
	err     error
}

type docReadMsg struct {
	doc mcp.ReadResult
	err error
}

// Model is the Bubble Tea v2 model for Lore's read-only documentation browser.
type Model struct {
	svc           mcp.Service
	width         int
	height        int
	focus         focusPane
	describe      mcp.DescribeResult
	hasDescribe   bool
	categories    []string
	categoryIndex int
	adrOnly       bool
	entries       []listEntry
	totalMatched  int
	selected      int
	activeQuery   string
	currentDoc    *mcp.ReadResult
	searchInput   textinput.Model
	viewport      viewport.Model
	errMsg        string
	loading       bool
}

var (
	headerStyle = lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color("230")).
			Background(lipgloss.Color("62")).
			Padding(0, 1)
	badgeStyle = lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color("230")).
			Background(lipgloss.Color("28")).
			Padding(0, 1)
	borderStyle = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(lipgloss.Color("240"))
	activeBorderStyle = lipgloss.NewStyle().
				Border(lipgloss.RoundedBorder()).
				BorderForeground(lipgloss.Color("63"))
	selectedRowStyle = lipgloss.NewStyle().
				Bold(true).
				Foreground(lipgloss.Color("230")).
				Background(lipgloss.Color("63"))
	mutedStyle = lipgloss.NewStyle().Foreground(lipgloss.Color("244"))
	errorStyle = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("196"))
)

// NewModel initializes a read-only Lore documentation browser backed by svc.
func NewModel(svc mcp.Service) Model {
	ti := textinput.New()
	ti.Placeholder = "Search docs... (Enter to search, Esc to cancel)"
	ti.Prompt = "/ "
	vp := viewport.New(viewport.WithWidth(60), viewport.WithHeight(20))
	return Model{
		svc:         svc,
		width:       100,
		height:      30,
		focus:       paneList,
		categories:  []string{""},
		searchInput: ti,
		viewport:    vp,
		loading:     true,
	}
}

func (m Model) Init() tea.Cmd {
	return m.loadInitial()
}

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

func (m *Model) layout() {
	listWidth := m.listWidth()
	readerWidth := max(24, m.width-listWidth-6)
	bodyHeight := max(6, m.height-6)
	m.searchInput.SetWidth(max(16, listWidth-4))
	m.viewport.SetWidth(readerWidth)
	m.viewport.SetHeight(bodyHeight)
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
}

func (m Model) listWidth() int {
	w := m.width / 3
	if w < 28 {
		w = 28
	}
	if w > 48 {
		w = 48
	}
	return w
}

func (m *Model) renderDocContent(doc mcp.ReadResult) {
	safe := Sanitize(doc.Content, true)
	wrap := max(20, m.viewport.Width()-2)
	rendered := safe
	if r, err := glamour.NewTermRenderer(
		glamour.WithStandardStyle("dark"),
		glamour.WithWordWrap(wrap),
	); err == nil {
		if out, rerr := r.Render(safe); rerr == nil {
			rendered = out
		}
	}
	m.viewport.SetContent(rendered)
	m.viewport.GotoTop()
}

func (m Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		m.layout()
		return m, nil
	case loadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		m.describe = msg.describe
		m.hasDescribe = true
		m.categories = []string{""}
		for _, c := range msg.describe.Categories {
			m.categories = append(m.categories, c.Name)
		}
		m.entries = docsToEntries(msg.list.Docs)
		m.totalMatched = msg.list.TotalMatched
		m.selected = 0
		m.layout()
		return m, m.readSelected()
	case docsLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		m.entries = msg.entries
		m.totalMatched = msg.total
		m.activeQuery = msg.query
		m.selected = 0
		if len(m.entries) == 0 {
			m.currentDoc = nil
			m.viewport.SetContent("No matching documents.")
			return m, nil
		}
		return m, m.readSelected()
	case docReadMsg:
		if msg.err != nil {
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		doc := msg.doc
		m.currentDoc = &doc
		m.renderDocContent(doc)
		return m, nil
	case tea.KeyPressMsg:
		return m.handleKey(msg)
	}
	if m.focus == paneReader {
		var cmd tea.Cmd
		m.viewport, cmd = m.viewport.Update(msg)
		return m, cmd
	}
	return m, nil
}

func (m Model) handleKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	key := msg.String()
	if key == "ctrl+c" {
		return m, tea.Quit
	}
	if m.focus == paneSearch {
		switch key {
		case "esc":
			m.searchInput.Blur()
			m.focus = paneList
			if m.activeQuery != "" {
				m.searchInput.SetValue("")
				m.loading = true
				return m, m.fetchDocs("")
			}
			return m, nil
		case "enter":
			m.searchInput.Blur()
			m.focus = paneList
			m.loading = true
			return m, m.fetchDocs(m.searchInput.Value())
		}
		var cmd tea.Cmd
		m.searchInput, cmd = m.searchInput.Update(msg)
		return m, cmd
	}

	switch key {
	case "q":
		return m, tea.Quit
	case "/":
		m.focus = paneSearch
		return m, m.searchInput.Focus()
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
		return m, m.fetchDocs(m.activeQuery)
	case "a":
		m.adrOnly = !m.adrOnly
		m.loading = true
		return m, m.fetchDocs(m.activeQuery)
	case "r":
		m.loading = true
		return m, m.fetchDocs(m.activeQuery)
	}

	if m.focus == paneReader {
		var cmd tea.Cmd
		m.viewport, cmd = m.viewport.Update(msg)
		return m, cmd
	}

	switch key {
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
	name := "lore"
	if m.hasDescribe && m.describe.ServerName != "" {
		name = Sanitize(m.describe.ServerName, false)
	}
	filter := "all"
	if cat := m.activeCategory(); cat != "" {
		filter = Sanitize(cat, false)
	}
	adrText := ""
	if m.hasDescribe && m.describe.Adr.Next.NextNumber != "" {
		adrText = fmt.Sprintf("  next ADR: %s", Sanitize(m.describe.Adr.Next.NextNumber, false))
	}
	info := fmt.Sprintf(" %s  docs:%d  category:%s%s", name, m.totalMatched, filter, adrText)
	if m.activeQuery != "" {
		info += fmt.Sprintf("  query:%q", Sanitize(m.activeQuery, false))
	}
	return lipgloss.JoinHorizontal(lipgloss.Center, headerStyle.Render("LORE"), badgeStyle.Render("READ-ONLY"), info)
}

func (m Model) renderListPane(width, height int) string {
	var b strings.Builder
	b.WriteString(m.searchInput.View())
	b.WriteString("\n\n")
	visibleRows := max(1, height-3)
	start := 0
	if m.selected >= visibleRows {
		start = m.selected - visibleRows + 1
	}
	end := min(len(m.entries), start+visibleRows)
	for i := start; i < end; i++ {
		e := m.entries[i]
		label := e.Path
		if e.Title != "" {
			label = fmt.Sprintf("%s — %s", e.Path, e.Title)
		}
		if len(label) > width-2 {
			label = label[:max(1, width-5)] + "..."
		}
		if i == m.selected {
			b.WriteString(selectedRowStyle.Width(width - 2).Render(label))
		} else {
			b.WriteString(label)
		}
		b.WriteString("\n")
	}
	if len(m.entries) == 0 && !m.loading {
		b.WriteString(mutedStyle.Render("No documents matched."))
	}
	style := borderStyle
	if m.focus == paneList || m.focus == paneSearch {
		style = activeBorderStyle
	}
	return style.Width(width).Height(height).Render(b.String())
}

func (m Model) renderReaderPane(width, height int) string {
	style := borderStyle
	if m.focus == paneReader {
		style = activeBorderStyle
	}
	return style.Width(width).Height(height).Render(m.viewport.View())
}

func (m Model) View() tea.View {
	bodyHeight := max(6, m.height-5)
	listW := m.listWidth()
	readerW := max(24, m.width-listW-4)
	body := lipgloss.JoinHorizontal(
		lipgloss.Top,
		m.renderListPane(listW, bodyHeight),
		m.renderReaderPane(readerW, bodyHeight),
	)
	footer := mutedStyle.Render("j/k navigate • enter open • tab pane • / search • c category • a ADRs • r refresh • q quit")
	if m.errMsg != "" {
		footer = errorStyle.Render("Error: " + m.errMsg)
	}
	v := tea.NewView(strings.Join([]string{m.renderHeader(), body, footer}, "\n"))
	v.AltScreen = true
	return v
}
