package ui

import (
	"strings"

	"charm.land/bubbles/v2/help"
	"charm.land/bubbles/v2/spinner"
	"charm.land/bubbles/v2/table"
	"charm.land/bubbles/v2/textinput"
	"charm.land/bubbles/v2/viewport"
	tea "charm.land/bubbletea/v2"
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
	svc               mcp.Service
	theme             Theme
	keys              keyMap
	help              help.Model
	spinner           spinner.Model
	width             int
	height            int
	mode              viewMode
	focus             focusPane
	describe          mcp.DescribeResult
	hasDescribe       bool
	categories        []string
	categoryIndex     int
	adrOnly           bool
	adrDocs           []mcp.DocSummary
	adrTotal          int
	adrLoaded         bool
	adrTable          table.Model
	overviewTable     table.Model
	entries           []listEntry
	totalMatched      int
	selected          int
	activeQuery       string
	currentDoc        *mcp.ReadResult
	searchInput       textinput.Model
	viewport          viewport.Model
	prompts           []mcp.PromptInfo
	promptsLoaded     bool
	skillSelected     int
	skillFocus        string
	skillEditing      bool
	skillFocusInput   textinput.Model
	currentPrompt     *mcp.PromptGetResult
	skillViewport     viewport.Model
	templateLoader    TemplateLoader
	templateFormatIdx int
	currentTemplate   *TemplateResult
	progressLoader    ProgressLoader
	progressStore     ProgressStore
	progress          ProgressReport
	progressLoaded    bool
	progressUI        progressActionState
	diagnosticsLoader DiagnosticsLoader
	diagnostics       DiagnosticSummary
	diagnosticsLoaded bool
	hasDiagnostics    bool
	statusNotice      string
	errMsg            string
	loading           bool
}

// NewModel initializes a read-only Lore documentation browser backed by svc.
func NewModel(svc mcp.Service) Model {
	return NewModelWithTheme(svc, NewTheme(true, NoColorEnabled()))
}

// NewModelWithProgress initializes a read-only browser with an optional opt-in progress loader.
func NewModelWithProgress(svc mcp.Service, loader ProgressLoader) Model {
	m := NewModel(svc)
	m.progressLoader = loader
	return m
}

// NewModelWithProgressStore initializes a browser with an opt-in CLI-delegated progress store.
func NewModelWithProgressStore(svc mcp.Service, store ProgressStore) Model {
	m := NewModel(svc)
	m.progressStore = store
	return m
}

// WithTemplateLoader attaches an optional read-only CLI-backed skill template loader.
func (m Model) WithTemplateLoader(loader TemplateLoader) Model {
	m.templateLoader = loader
	return m
}

// WithDiagnosticsLoader attaches an optional read-only ADR 0019 diagnostics loader.
func (m Model) WithDiagnosticsLoader(loader DiagnosticsLoader) Model {
	m.diagnosticsLoader = loader
	return m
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
		progressUI:      progressActionState{topicInput: newProgressTopicInput()},
		loading:         true,
	}
}

func (m Model) Init() tea.Cmd {
	return tea.Batch(m.loadInitial(), m.spinner.Tick, tea.RequestBackgroundColor)
}

func (m *Model) applyTheme(dark bool) {
	m.theme = NewTheme(dark, m.theme.Palette.NoColor)
	m.spinner.Style = m.theme.Spinner
	m.adrTable.SetStyles(m.theme.TableStyles())
	m.overviewTable.SetStyles(m.theme.TableStyles())
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.activeTemplateFormat() != "" && m.currentTemplate != nil {
		m.renderTemplateContent(*m.currentTemplate)
	} else if m.currentPrompt != nil {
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
	m.progressUI.topicInput.SetWidth(max(16, readerWidth-6))
	m.help.SetWidth(max(20, m.width-2))
	m.viewport.SetWidth(readerWidth)
	m.viewport.SetHeight(max(3, bodyHeight-3))
	m.skillViewport.SetWidth(readerWidth)
	m.skillViewport.SetHeight(max(3, bodyHeight-3))
	m.syncTablesLayout(max(36, m.width-4), bodyHeight)
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.activeTemplateFormat() != "" && m.currentTemplate != nil {
		m.renderTemplateContent(*m.currentTemplate)
	} else if m.currentPrompt != nil {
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
		return m.applyPromptsListed(msg)
	case promptLoadedMsg:
		return m.applyPromptLoaded(msg)
	case templateLoadedMsg:
		return m.applyTemplateLoaded(msg)
	case progressLoadedMsg:
		return m.applyProgressLoaded(msg)
	case progressActionMsg:
		return m.applyProgressAction(msg)
	case diagnosticsLoadedMsg:
		return m.applyDiagnosticsLoaded(msg)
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
	if m.progressActionActive() {
		return m.handleProgressActionKey(msg)
	}
	if m.skillEditing {
		return m.handleSkillFocusKey(msg)
	}
	if m.focus == paneSearch {
		return m.handleSearchKey(msg)
	}
	m.statusNotice = ""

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
		if m.diagnosticsLoader != nil && !m.diagnosticsLoaded {
			return m, m.loadDiagnostics()
		}
		return m, nil
	case "4":
		m.mode = modeSkills
		m.focus = paneList
		var cmds []tea.Cmd
		if !m.promptsLoaded {
			m.loading = true
			cmds = append(cmds, m.loadPrompts(), m.spinner.Tick)
		}
		if m.hasProgressReader() && !m.progressLoaded {
			cmds = append(cmds, m.loadProgress())
		}
		if len(cmds) > 0 {
			return m, tea.Batch(cmds...)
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
			cmds := []tea.Cmd{m.loadInitial(), m.spinner.Tick}
			if m.diagnosticsLoader != nil {
				cmds = append(cmds, m.loadDiagnostics())
			}
			return m, tea.Batch(cmds...)
		}
		if m.mode == modeSkills {
			cmds := []tea.Cmd{m.loadPrompts(), m.spinner.Tick}
			if m.hasProgressReader() {
				cmds = append(cmds, m.loadProgress())
			}
			if m.activeTemplateFormat() != "" {
				cmds = append(cmds, m.loadSkillTemplate())
			}
			return m, tea.Batch(cmds...)
		}
		return m, tea.Batch(m.fetchDocs(m.activeQuery), m.spinner.Tick)
	}

	if m.mode == modeSkills {
		return m.handleSkillKey(msg)
	}
	if m.mode != modeBrowse {
		return m.handleTableKey(msg)
	}
	return m.handleBrowseKey(msg)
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
	} else if m.statusNotice != "" {
		footer = m.theme.PillEmerald.Render("Progress") + " " + m.theme.Muted.Render(m.statusNotice)
	}
	v := tea.NewView(strings.Join([]string{m.renderHeader(), body, footer}, "\n"))
	v.AltScreen = true
	return v
}
