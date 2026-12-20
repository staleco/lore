package ui

import (
	"fmt"
	"math"
	"strings"

	"charm.land/bubbles/v2/textinput"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

const maxSkillFocusChars = 200

type promptsListedMsg struct {
	prompts []mcp.PromptInfo
	err     error
}

type promptLoadedMsg struct {
	name   string
	focus  string
	result mcp.PromptGetResult
	err    error
}

func newSkillFocusInput() textinput.Model {
	ti := textinput.New()
	ti.Placeholder = "Focus topic... (Enter to apply, Esc to clear)"
	ti.Prompt = "f "
	ti.CharLimit = maxSkillFocusChars
	return ti
}

func (m Model) loadPrompts() tea.Cmd {
	return func() tea.Msg {
		res, err := m.svc.ListPrompts()
		if err != nil {
			return promptsListedMsg{err: err}
		}
		return promptsListedMsg{prompts: res.Prompts}
	}
}

func (m Model) loadSelectedPrompt() tea.Cmd {
	if m.skillSelected < 0 || m.skillSelected >= len(m.prompts) {
		return nil
	}
	name := m.prompts[m.skillSelected].Name
	focus := m.skillFocus
	return func() tea.Msg {
		res, err := m.svc.GetPrompt(name, focus)
		return promptLoadedMsg{name: name, focus: focus, result: res, err: err}
	}
}

func (m Model) selectedSkillName() string {
	if m.skillSelected < 0 || m.skillSelected >= len(m.prompts) {
		return ""
	}
	return m.prompts[m.skillSelected].Name
}

func (m *Model) renderPromptContent(res mcp.PromptGetResult) {
	var parts []string
	for _, msg := range res.Messages {
		if msg.Content.Text != "" {
			parts = append(parts, Sanitize(msg.Content.Text, true))
		}
	}
	if m.selectedSkillName() == "learn" {
		if progressSection := formatProgressMarkdown(m.progress.Entries); progressSection != "" {
			parts = append(parts, progressSection)
		}
	}
	safe := strings.Join(parts, "\n\n")
	if safe == "" {
		safe = "No prompt text returned."
	}
	m.skillViewport.SetContent(m.renderMarkdown(safe, m.skillViewport.Width()))
	m.skillViewport.GotoTop()
}

func (m Model) applyPromptsListed(msg promptsListedMsg) (tea.Model, tea.Cmd) {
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
}

func (m Model) applyPromptLoaded(msg promptLoadedMsg) (tea.Model, tea.Cmd) {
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
}

func (m Model) handleSkillFocusKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.skillFocusInput.Blur()
		m.skillEditing = false
		if m.skillFocus != "" {
			m.skillFocus = ""
			m.skillFocusInput.SetValue("")
			m.templateFormatIdx = 0
			m.currentTemplate = nil
			m.loading = true
			return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
		}
		return m, nil
	case "enter":
		m.skillFocusInput.Blur()
		m.skillEditing = false
		m.skillFocus = strings.TrimSpace(m.skillFocusInput.Value())
		m.skillFocusInput.SetValue(m.skillFocus)
		m.templateFormatIdx = 0
		m.currentTemplate = nil
		m.loading = true
		return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
	}
	var cmd tea.Cmd
	m.skillFocusInput, cmd = m.skillFocusInput.Update(msg)
	return m, cmd
}

func (m Model) handleSkillKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.mode = modeBrowse
		m.focus = paneList
		return m, nil
	case "f":
		m.skillEditing = true
		return m, m.skillFocusInput.Focus()
	case "e":
		return m.cycleSkillTemplate()
	case "p":
		if m.selectedSkillName() == "learn" {
			return m.startProgressRecord()
		}
	case "d":
		if m.selectedSkillName() == "learn" {
			return m.startProgressRemove()
		}
	case "X":
		if m.selectedSkillName() == "learn" {
			return m.startProgressClear()
		}
	case "tab":
		if m.focus == paneList {
			m.focus = paneReader
		} else {
			m.focus = paneList
		}
		return m, nil
	}

	if m.focus == paneReader {
		var cmd tea.Cmd
		m.skillViewport, cmd = m.skillViewport.Update(msg)
		return m, cmd
	}

	switch msg.String() {
	case "j", "down":
		if m.skillSelected < len(m.prompts)-1 {
			m.skillSelected++
			m.currentPrompt = nil
			m.currentTemplate = nil
			m.loading = true
			if m.activeTemplateFormat() != "" {
				return m, tea.Batch(m.loadSkillTemplate(), m.spinner.Tick)
			}
			return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
		}
	case "k", "up":
		if m.skillSelected > 0 {
			m.skillSelected--
			m.currentPrompt = nil
			m.currentTemplate = nil
			m.loading = true
			if m.activeTemplateFormat() != "" {
				return m, tea.Batch(m.loadSkillTemplate(), m.spinner.Tick)
			}
			return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
		}
	case "enter":
		m.focus = paneReader
		if m.activeTemplateFormat() != "" && m.currentTemplate == nil && len(m.prompts) > 0 {
			m.loading = true
			return m, tea.Batch(m.loadSkillTemplate(), m.spinner.Tick)
		}
		if m.currentPrompt == nil && len(m.prompts) > 0 {
			m.loading = true
			return m, tea.Batch(m.loadSelectedPrompt(), m.spinner.Tick)
		}
		return m, nil
	}
	return m, nil
}

func (m Model) renderSkillsListPane(width, height int) string {
	var b strings.Builder
	b.WriteString(m.skillFocusInput.View())
	b.WriteString("\n")
	if m.skillFocus != "" {
		b.WriteString(m.theme.Muted.Render(fmt.Sprintf("Focus: %q", Sanitize(m.skillFocus, false))))
	} else {
		b.WriteString(m.theme.Divider.Render(strings.Repeat("─", max(1, width-2))))
	}
	b.WriteString("\n")

	innerW := max(8, width-2)
	for i, prompt := range m.prompts {
		name := Sanitize(prompt.Name, false)
		desc := Sanitize(prompt.Description, false)
		if i == m.skillSelected {
			b.WriteString(m.theme.SelectedRow.Width(innerW).Render("▸ /" + truncate(name, innerW-3)))
		} else {
			b.WriteString(m.theme.RowPath.Render("  /" + truncate(name, innerW-3)))
		}
		b.WriteString("\n")
		if desc != "" {
			b.WriteString(m.theme.Snippet.Render("  " + truncate(desc, innerW-2)))
			b.WriteString("\n")
		}
	}
	if len(m.prompts) == 0 && !m.loading {
		b.WriteString(m.theme.Muted.Render("No read-only skills advertised."))
	}
	style := m.theme.Pane
	if m.focus == paneList || m.skillEditing {
		style = m.theme.ActivePane
	}
	return style.Width(width).Height(height).Render(b.String())
}

func (m Model) renderSkillMeta(width int) string {
	if len(m.prompts) == 0 || m.skillSelected < 0 || m.skillSelected >= len(m.prompts) {
		return m.theme.Muted.Render("Select a read-only skill prompt.")
	}
	prompt := m.prompts[m.skillSelected]
	name := Sanitize(prompt.Name, false)
	desc := Sanitize(prompt.Description, false)
	pct := int(math.Round(m.skillViewport.ScrollPercent() * 100))
	top := m.theme.DocTitle.Render(truncate("/"+name+" — "+desc, max(12, width-4)))
	var metaParts []string
	if format := m.activeTemplateFormat(); format != "" {
		metaParts = append(metaParts,
			m.theme.PillCobalt.Render("template: "+format),
			m.theme.PillEmerald.Render("read-only"),
		)
		if m.currentTemplate != nil && m.currentTemplate.SuggestedFileName != "" {
			metaParts = append(metaParts, m.theme.PillIris.Render("file: "+truncate(Sanitize(m.currentTemplate.SuggestedFileName, false), 32)))
		}
	} else {
		metaParts = append(metaParts,
			m.theme.PillCobalt.Render("MCP prompt"),
			m.theme.PillEmerald.Render("read-only"),
		)
		if m.skillFocus != "" {
			metaParts = append(metaParts, m.theme.PillIris.Render("focus: "+truncate(Sanitize(m.skillFocus, false), 28)))
		}
	}
	if name == "learn" && len(m.progress.Entries) > 0 {
		noun := "topics"
		if len(m.progress.Entries) == 1 {
			noun = "topic"
		}
		metaParts = append(metaParts, m.theme.PillAmber.Render(fmt.Sprintf("progress: %d %s", len(m.progress.Entries), noun)))
	}
	metaParts = append(metaParts, m.theme.Muted.Render(fmt.Sprintf("%d%%", pct)))
	divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))
	return strings.Join([]string{top, strings.Join(metaParts, " "), divider}, "\n")
}

func (m Model) renderSkillsView(bodyHeight int) string {
	listW := m.listWidth()
	readerW := max(24, m.width-listW-4)
	readerParts := []string{m.renderSkillMeta(readerW)}
	if bar := m.renderProgressActionBar(readerW); bar != "" {
		readerParts = append(readerParts, bar)
	}
	readerParts = append(readerParts, m.skillViewport.View())
	readerContent := strings.Join(readerParts, "\n")
	readerStyle := m.theme.Pane
	if (m.focus == paneReader && !m.skillEditing) || m.progressActionActive() {
		readerStyle = m.theme.ActivePane
	}
	return lipgloss.JoinHorizontal(
		lipgloss.Top,
		m.renderSkillsListPane(listW, bodyHeight),
		readerStyle.Width(readerW).Height(bodyHeight).Render(readerContent),
	)
}
