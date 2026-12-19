package ui

import (
	"fmt"
	"math"
	"strings"

	"charm.land/bubbles/v2/help"
	"charm.land/bubbles/v2/spinner"
	"charm.land/bubbles/v2/table"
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
	svc             mcp.Service
	theme           Theme
	keys            keyMap
	help            help.Model
	spinner         spinner.Model
	width           int
	height          int
	mode            viewMode
	focus           focusPane
	describe        mcp.DescribeResult
	hasDescribe     bool
	categories      []string
	categoryIndex   int
	adrOnly         bool
	adrDocs         []mcp.DocSummary
	adrTotal        int
	adrLoaded       bool
	adrTable        table.Model
	overviewTable   table.Model
	entries         []listEntry
	totalMatched    int
	selected        int
	activeQuery     string
	currentDoc      *mcp.ReadResult
	searchInput     textinput.Model
	viewport        viewport.Model
	prompts         []mcp.PromptInfo
	promptsLoaded   bool
	skillSelected   int
	skillFocus      string
	skillEditing    bool
	skillFocusInput textinput.Model
	currentPrompt   *mcp.PromptGetResult
	skillViewport   viewport.Model
	errMsg          string
	loading         bool
}

// NewModel initializes a read-only Lore documentation browser backed by svc.
func NewModel(svc mcp.Service) Model {
	return NewModelWithTheme(svc, NewTheme(true, NoColorEnabled()))
}

// NewModelWithTheme initializes a Model with an explicit Theme (useful in tests).
func NewModelWithTheme(svc mcp.Service, theme Theme) Model {
	ti := textinput.New()
	ti.Placeholder = "Search docs... (Enter to search, Esc to cancel)"
	ti.Prompt = "/ "
	sp := spinner.New(spinner.WithSpinner(spinner.Dot), spinner.WithStyle(theme.Spinner))
	vp := viewport.New(viewport.WithWidth(60), viewport.WithHeight(20))
	svp := viewport.New(viewport.WithWidth(60), viewport.WithHeight(20))
	h := help.New()
	return Model{
		svc:             svc,
		theme:           theme,
		keys:            defaultKeys(),
		help:            h,
		spinner:         sp,
		width:           100,
		height:          30,
		mode:            modeBrowse,
		focus:           paneList,
		categories:      []string{""},
		adrTable:        newAdrTable(theme),
		overviewTable:   newOverviewTable(theme),
		searchInput:     ti,
		viewport:        vp,
		skillFocusInput: newSkillFocusInput(),
		skillViewport:   svp,
		loading:         true,
	}
}

func (m Model) Init() tea.Cmd {
	return tea.Batch(m.loadInitial(), m.spinner.Tick, tea.RequestBackgroundColor)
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

func (m *Model) applyTheme(dark bool) {
	m.theme = NewTheme(dark, m.theme.Palette.NoColor)
	m.spinner.Style = m.theme.Spinner
	m.adrTable.SetStyles(m.theme.TableStyles())
	m.overviewTable.SetStyles(m.theme.TableStyles())
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.currentPrompt != nil {
		m.renderPromptContent(*m.currentPrompt)
	}
}

func (m *Model) layout() {
	listWidth := m.listWidth()
	readerWidth := max(24, m.width-listWidth-6)
	footerLines := 1
	if m.help.ShowAll {
		footerLines = 4
	}
	bodyHeight := max(6, m.height-4-footerLines)
	m.searchInput.SetWidth(max(16, listWidth-4))
	m.skillFocusInput.SetWidth(max(16, listWidth-4))
	m.help.SetWidth(max(20, m.width-2))
	m.viewport.SetWidth(readerWidth)
	m.viewport.SetHeight(max(3, bodyHeight-3))
	m.skillViewport.SetWidth(readerWidth)
	m.skillViewport.SetHeight(max(3, bodyHeight-3))
	m.syncTablesLayout(max(36, m.width-4), bodyHeight)
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.currentPrompt != nil {
		m.renderPromptContent(*m.currentPrompt)
	}
}

func (m Model) listWidth() int {
	w := m.width / 3
	if w < 30 {
		w = 30
	}
	if w > 50 {
		w = 50
	}
	return w
}

func (m *Model) renderDocContent(doc mcp.ReadResult) {
	safe := Sanitize(doc.Content, true)
	wrap := max(20, m.viewport.Width()-2)
	rendered := safe
	if r, err := glamour.NewTermRenderer(
		glamour.WithStyles(m.theme.GlamourStyle()),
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
	case tea.BackgroundColorMsg:
		m.applyTheme(msg.IsDark())
		return m, nil
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		m.layout()
		return m, nil
	case spinner.TickMsg:
		if !m.loading {
			return m, nil
		}
		var cmd tea.Cmd
		m.spinner, cmd = m.spinner.Update(msg)
		return m, cmd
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
		m.adrLoaded = false
		m.populateOverviewTable()
		m.layout()
		return m, m.readSelected()
	case adrLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		m.adrDocs = msg.docs
		m.adrTotal = msg.total
		m.adrLoaded = true
		m.populateAdrTable()
		return m, nil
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
	case promptsListedMsg:
		if msg.err != nil {
			m.loading = false
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		m.prompts = msg.prompts
		m.promptsLoaded = true
		if m.skillSelected >= len(m.prompts) {
			m.skillSelected = 0
		}
		if len(m.prompts) == 0 {
			m.loading = false
			m.currentPrompt = nil
			m.skillViewport.SetContent("No read-only skills advertised.")
			return m, nil
		}
		return m, m.loadSelectedPrompt()
	case promptLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = Sanitize(msg.err.Error(), false)
			return m, nil
		}
		m.errMsg = ""
		res := msg.result
		m.currentPrompt = &res
		m.renderPromptContent(res)
		return m, nil
	case tea.KeyPressMsg:
		return m.handleKey(msg)
	}
	if m.focus == paneReader {
		var cmd tea.Cmd
		if m.mode == modeSkills {
			m.skillViewport, cmd = m.skillViewport.Update(msg)
		} else {
			m.viewport, cmd = m.viewport.Update(msg)
		}
		return m, cmd
	}
	return m, nil
}

func (m Model) handleKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	keyStr := msg.String()
	if keyStr == "ctrl+c" {
		return m, tea.Quit
	}
	if m.skillEditing {
		return m.handleSkillFocusKey(msg)
	}
	if m.focus == paneSearch {
		switch keyStr {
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

	switch keyStr {
	case "q":
		return m, tea.Quit
	case "1":
		m.mode = modeBrowse
		m.focus = paneList
		return m, nil
	case "2":
		m.mode = modeAdrTable
		if !m.adrLoaded {
			m.loading = true
			return m, tea.Batch(m.loadAdrs(), m.spinner.Tick)
		}
		return m, nil
	case "3":
		m.mode = modeOverview
		m.populateOverviewTable()
		return m, nil
	case "4":
		m.mode = modeSkills
		m.focus = paneList
		if !m.promptsLoaded {
			m.loading = true
			return m, tea.Batch(m.loadPrompts(), m.spinner.Tick)
		}
		return m, nil
	case "/":
		m.mode = modeBrowse
		m.focus = paneSearch
		return m, m.searchInput.Focus()
	case "?":
		m.help.ShowAll = !m.help.ShowAll
		m.layout()
		return m, nil
	case "t":
		m.applyTheme(!m.theme.Palette.Dark)
		return m, nil
	case "r":
		m.loading = true
		if m.mode == modeAdrTable {
			return m, tea.Batch(m.loadAdrs(), m.spinner.Tick)
		}
		if m.mode == modeOverview {
			return m, tea.Batch(m.loadInitial(), m.spinner.Tick)
		}
		if m.mode == modeSkills {
			return m, tea.Batch(m.loadPrompts(), m.spinner.Tick)
		}
		return m, tea.Batch(m.fetchDocs(m.activeQuery), m.spinner.Tick)
	}

	if m.mode == modeSkills {
		return m.handleSkillKey(msg)
	}
	if m.mode != modeBrowse {
		return m.handleTableKey(msg)
	}

	switch keyStr {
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

	switch keyStr {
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

func (m Model) View() tea.View {
	footerLines := 1
	if m.help.ShowAll {
		footerLines = 4
	}
	bodyHeight := max(6, m.height-3-footerLines)
	var body string
	switch m.mode {
	case modeAdrTable:
		body = m.renderAdrTablePane(max(36, m.width-2), bodyHeight)
	case modeOverview:
		body = m.renderOverviewPane(max(36, m.width-2), bodyHeight)
	case modeSkills:
		body = m.renderSkillsView(bodyHeight)
	default:
		listW := m.listWidth()
		readerW := max(24, m.width-listW-4)
		body = lipgloss.JoinHorizontal(
			lipgloss.Top,
			m.renderListPane(listW, bodyHeight),
			m.renderReaderPane(readerW, bodyHeight),
		)
	}
	footer := m.help.View(m.keys)
	if m.errMsg != "" {
		footer = m.theme.Error.Render("Error: " + m.errMsg)
	}
	v := tea.NewView(strings.Join([]string{m.renderHeader(), body, footer}, "\n"))
	v.AltScreen = true
	return v
}
