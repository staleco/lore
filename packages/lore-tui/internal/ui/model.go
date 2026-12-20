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
	adrTemplateLoader AdrTemplateLoader
	adrTemplateUI     adrTemplateState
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
	auditUI           auditState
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

// WithAdrTemplateLoader attaches an optional read-only CLI-backed ADR template loader.
func (m Model) WithAdrTemplateLoader(loader AdrTemplateLoader) Model {
	m.adrTemplateLoader = loader
	return m
}

// WithAuditLoader attaches an optional read-only CLI-backed docs audit loader.
func (m Model) WithAuditLoader(loader AuditLoader) Model {
	m.auditUI.loader = loader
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
		adrTemplateUI:   newAdrTemplateState(),
		overviewTable:   newOverviewTable(theme),
		auditUI:         newAuditState(theme),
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
	m.auditUI.table.SetStyles(m.theme.TableStyles())
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.activeTemplateFormat() != "" && m.currentTemplate != nil {
		m.renderTemplateContent(*m.currentTemplate)
	} else if m.currentPrompt != nil {
		m.renderPromptContent(*m.currentPrompt)
	}
	if m.adrTemplateUI.preview != nil {
		m.renderAdrTemplateContent(*m.adrTemplateUI.preview)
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
	m.adrTemplateUI.input.SetWidth(max(20, m.width-20))
	m.adrTemplateUI.viewport.SetWidth(max(36, m.width-6))
	m.adrTemplateUI.viewport.SetHeight(max(4, bodyHeight-5))
	m.syncTablesLayout(max(36, m.width-4), bodyHeight)
	if m.currentDoc != nil {
		m.renderDocContent(*m.currentDoc)
	}
	if m.activeTemplateFormat() != "" && m.currentTemplate != nil {
		m.renderTemplateContent(*m.currentTemplate)
	} else if m.currentPrompt != nil {
		m.renderPromptContent(*m.currentPrompt)
	}
	if m.adrTemplateUI.preview != nil {
		m.renderAdrTemplateContent(*m.adrTemplateUI.preview)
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
