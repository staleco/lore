package ui

import (
	"charm.land/bubbles/v2/spinner"
	tea "charm.land/bubbletea/v2"
)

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
		return m.applyLoaded(msg)
	case adrLoadedMsg:
		return m.applyAdrLoaded(msg)
	case adrTemplateLoadedMsg:
		return m.applyAdrTemplateLoaded(msg)
	case docsLoadedMsg:
		return m.applyDocsLoaded(msg)
	case docReadMsg:
		return m.applyDocRead(msg)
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
	case auditLoadedMsg:
		return m.applyAuditLoaded(msg)
	case tea.KeyPressMsg:
		return m.handleKey(msg)
	}
	return m.updateActiveViewport(msg)
}

func (m Model) applyLoaded(msg loadedMsg) (tea.Model, tea.Cmd) {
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
}

func (m Model) applyAdrLoaded(msg adrLoadedMsg) (tea.Model, tea.Cmd) {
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
}

func (m Model) applyDocsLoaded(msg docsLoadedMsg) (tea.Model, tea.Cmd) {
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
}

func (m Model) applyDocRead(msg docReadMsg) (tea.Model, tea.Cmd) {
	if msg.err != nil {
		m.errMsg = Sanitize(msg.err.Error(), false)
		return m, nil
	}
	m.errMsg = ""
	doc := msg.doc
	m.currentDoc = &doc
	m.renderDocContent(doc)
	return m, nil
}

func (m Model) updateActiveViewport(msg tea.Msg) (tea.Model, tea.Cmd) {
	if m.focus != paneReader {
		return m, nil
	}
	var cmd tea.Cmd
	if m.mode == modeSkills {
		m.skillViewport, cmd = m.skillViewport.Update(msg)
	} else {
		m.viewport, cmd = m.viewport.Update(msg)
	}
	return m, cmd
}

func (m Model) handleKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	keyStr := msg.String()
	if keyStr == "ctrl+c" {
		return m, tea.Quit
	}
	if m.progressActionActive() {
		return m.handleProgressActionKey(msg)
	}
	if m.adrTemplateUI.editing {
		return m.handleAdrTemplateInputKey(msg)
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
		return m.switchToAdrView()
	case "3":
		return m.switchToOverviewView()
	case "4":
		return m.switchToSkillsView()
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
		return m.handleRefreshKey()
	}

	if m.mode == modeSkills {
		return m.handleSkillKey(msg)
	}
	if m.mode != modeBrowse {
		return m.handleTableKey(msg)
	}
	return m.handleBrowseKey(msg)
}

func (m Model) switchToAdrView() (tea.Model, tea.Cmd) {
	m.mode = modeAdrTable
	if !m.adrLoaded {
		m.loading = true
		return m, tea.Batch(m.loadAdrs(), m.spinner.Tick)
	}
	return m, nil
}

func (m Model) switchToOverviewView() (tea.Model, tea.Cmd) {
	m.mode = modeOverview
	m.populateOverviewTable()
	var cmds []tea.Cmd
	if m.diagnosticsLoader != nil && !m.diagnosticsLoaded {
		cmds = append(cmds, m.loadDiagnostics())
	}
	if m.auditUI.loader != nil && !m.auditUI.loaded {
		cmds = append(cmds, m.loadAudit())
	}
	if len(cmds) == 1 {
		return m, cmds[0]
	}
	if len(cmds) > 1 {
		return m, tea.Batch(cmds...)
	}
	return m, nil
}

func (m Model) switchToSkillsView() (tea.Model, tea.Cmd) {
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
}

func (m Model) handleRefreshKey() (tea.Model, tea.Cmd) {
	m.loading = true
	if m.mode == modeAdrTable {
		return m, tea.Batch(m.loadAdrs(), m.spinner.Tick)
	}
	if m.mode == modeOverview {
		cmds := []tea.Cmd{m.loadInitial(), m.spinner.Tick}
		if m.diagnosticsLoader != nil {
			cmds = append(cmds, m.loadDiagnostics())
		}
		if m.auditUI.loader != nil {
			cmds = append(cmds, m.loadAudit())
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
