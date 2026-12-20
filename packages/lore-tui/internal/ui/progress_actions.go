package ui

import (
	"fmt"
	"strings"

	"charm.land/bubbles/v2/textinput"
	tea "charm.land/bubbletea/v2"
)

const maxProgressTopicChars = 80

var progressStatuses = []string{"in-progress", "completed", "skipped"}

type progressActionKind int

const (
	progressActionNone progressActionKind = iota
	progressActionRecordInput
	progressActionRecordConfirm
	progressActionRemoveSelect
	progressActionRemoveConfirm
	progressActionClearConfirm
)

type progressActionState struct {
	kind         progressActionKind
	topicInput   textinput.Model
	statusIdx    int
	pendingTopic string
	removeIdx    int
}

type progressActionMsg struct {
	notice string
	err    error
}

func newProgressTopicInput() textinput.Model {
	ti := textinput.New()
	ti.Placeholder = "Topic (e.g. idempotency)..."
	ti.Prompt = "p "
	ti.CharLimit = maxProgressTopicChars
	return ti
}

func (m Model) hasProgressReader() bool {
	return m.progressStore != nil || m.progressLoader != nil
}

func (m Model) progressActionActive() bool {
	return m.progressUI.kind != progressActionNone
}

func (m *Model) resetProgressAction() {
	m.progressUI.kind = progressActionNone
	m.progressUI.topicInput.Blur()
	m.progressUI.pendingTopic = ""
	m.progressUI.removeIdx = 0
}

func (m Model) currentProgressStatus() string {
	idx := m.progressUI.statusIdx
	if idx < 0 || idx >= len(progressStatuses) {
		return progressStatuses[0]
	}
	return progressStatuses[idx]
}

func (m Model) startProgressRecord() (tea.Model, tea.Cmd) {
	if m.selectedSkillName() != "learn" {
		return m, nil
	}
	if m.progressStore == nil {
		m.statusNotice = "Local progress requires a registered --workspace or --project."
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = ""
	m.progressUI.kind = progressActionRecordInput
	m.progressUI.statusIdx = 0
	m.progressUI.pendingTopic = ""
	prefill := strings.TrimSpace(Sanitize(m.skillFocus, false))
	if len(prefill) > maxProgressTopicChars {
		prefill = prefill[:maxProgressTopicChars]
	}
	m.progressUI.topicInput.SetValue(prefill)
	return m, m.progressUI.topicInput.Focus()
}

func (m Model) startProgressRemove() (tea.Model, tea.Cmd) {
	if m.selectedSkillName() != "learn" {
		return m, nil
	}
	if m.progressStore == nil {
		m.statusNotice = "Local progress requires a registered --workspace or --project."
		return m, nil
	}
	if len(m.progress.Entries) == 0 {
		m.statusNotice = "No saved learning progress topics to remove."
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = ""
	m.progressUI.kind = progressActionRemoveSelect
	m.progressUI.removeIdx = 0
	m.progressUI.pendingTopic = m.progress.Entries[0].Topic
	return m, nil
}

func (m Model) startProgressClear() (tea.Model, tea.Cmd) {
	if m.selectedSkillName() != "learn" {
		return m, nil
	}
	if m.progressStore == nil {
		m.statusNotice = "Local progress requires a registered --workspace or --project."
		return m, nil
	}
	if len(m.progress.Entries) == 0 {
		m.statusNotice = "No saved learning progress to clear."
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = ""
	m.progressUI.kind = progressActionClearConfirm
	return m, nil
}

func (m Model) handleProgressActionKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch m.progressUI.kind {
	case progressActionRecordInput:
		return m.handleRecordInputKey(msg)
	case progressActionRecordConfirm:
		return m.handleRecordConfirmKey(msg)
	case progressActionRemoveSelect:
		return m.handleRemoveSelectKey(msg)
	case progressActionRemoveConfirm:
		return m.handleRemoveConfirmKey(msg)
	case progressActionClearConfirm:
		return m.handleClearConfirmKey(msg)
	default:
		return m, nil
	}
}

func (m Model) handleRecordInputKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.resetProgressAction()
		m.statusNotice = "Cancelled."
		return m, nil
	case "tab":
		m.progressUI.statusIdx = (m.progressUI.statusIdx + 1) % len(progressStatuses)
		return m, nil
	case "enter":
		topic := strings.TrimSpace(Sanitize(m.progressUI.topicInput.Value(), false))
		if topic == "" {
			m.errMsg = "Enter a non-empty learning topic before confirming."
			return m, nil
		}
		m.errMsg = ""
		m.progressUI.topicInput.Blur()
		m.progressUI.pendingTopic = topic
		m.progressUI.kind = progressActionRecordConfirm
		return m, nil
	}
	var cmd tea.Cmd
	m.progressUI.topicInput, cmd = m.progressUI.topicInput.Update(msg)
	return m, cmd
}

func (m Model) handleRecordConfirmKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "y", "Y":
		store := m.progressStore
		topic := m.progressUI.pendingTopic
		status := m.currentProgressStatus()
		m.resetProgressAction()
		if store == nil {
			return m, nil
		}
		m.loading = true
		return m, tea.Batch(func() tea.Msg {
			notice, err := store.Record(topic, status)
			return progressActionMsg{notice: notice, err: err}
		}, m.spinner.Tick)
	case "n", "N", "esc":
		m.resetProgressAction()
		m.statusNotice = "Cancelled."
		return m, nil
	}
	return m, nil
}

func (m Model) handleRemoveSelectKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	if len(m.progress.Entries) == 0 {
		m.resetProgressAction()
		return m, nil
	}
	switch msg.String() {
	case "esc":
		m.resetProgressAction()
		m.statusNotice = "Cancelled."
		return m, nil
	case "j", "down", "tab":
		m.progressUI.removeIdx = (m.progressUI.removeIdx + 1) % len(m.progress.Entries)
		m.progressUI.pendingTopic = m.progress.Entries[m.progressUI.removeIdx].Topic
		return m, nil
	case "k", "up":
		m.progressUI.removeIdx = (m.progressUI.removeIdx - 1 + len(m.progress.Entries)) % len(m.progress.Entries)
		m.progressUI.pendingTopic = m.progress.Entries[m.progressUI.removeIdx].Topic
		return m, nil
	case "enter":
		m.progressUI.pendingTopic = m.progress.Entries[m.progressUI.removeIdx].Topic
		m.progressUI.kind = progressActionRemoveConfirm
		return m, nil
	}
	return m, nil
}

func (m Model) handleRemoveConfirmKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "y", "Y":
		store := m.progressStore
		topic := m.progressUI.pendingTopic
		m.resetProgressAction()
		if store == nil {
			return m, nil
		}
		m.loading = true
		return m, tea.Batch(func() tea.Msg {
			notice, err := store.Remove(topic)
			return progressActionMsg{notice: notice, err: err}
		}, m.spinner.Tick)
	case "n", "N", "esc":
		m.resetProgressAction()
		m.statusNotice = "Cancelled."
		return m, nil
	}
	return m, nil
}

func (m Model) handleClearConfirmKey(msg tea.KeyPressMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "y", "Y":
		store := m.progressStore
		m.resetProgressAction()
		if store == nil {
			return m, nil
		}
		m.loading = true
		return m, tea.Batch(func() tea.Msg {
			notice, err := store.Clear()
			return progressActionMsg{notice: notice, err: err}
		}, m.spinner.Tick)
	case "n", "N", "esc":
		m.resetProgressAction()
		m.statusNotice = "Cancelled."
		return m, nil
	}
	return m, nil
}

func (m Model) applyProgressAction(msg progressActionMsg) (tea.Model, tea.Cmd) {
	m.loading = false
	if msg.err != nil {
		m.errMsg = Sanitize(msg.err.Error(), false)
		m.statusNotice = ""
		return m, nil
	}
	m.errMsg = ""
	m.statusNotice = Sanitize(msg.notice, false)
	if m.hasProgressReader() {
		return m, m.loadProgress()
	}
	return m, nil
}

func (m Model) renderProgressActionBar(width int) string {
	divider := m.theme.Divider.Render(strings.Repeat("─", max(1, width-2)))
	var lines []string
	switch m.progressUI.kind {
	case progressActionRecordInput:
		lines = []string{
			m.theme.PillAmber.Render("Record progress") + " " + m.theme.PillIris.Render(m.currentProgressStatus()),
			m.progressUI.topicInput.View(),
			m.theme.Muted.Render("Tab: status · Enter: confirm · Esc: cancel"),
		}
	case progressActionRecordConfirm:
		topic := truncate(Sanitize(m.progressUI.pendingTopic, false), max(12, width-24))
		lines = []string{
			m.theme.PillAmber.Render("Confirm write") + " " + m.theme.RowPath.Render(
				fmt.Sprintf("Record %q (%s)? [y/N]", topic, m.currentProgressStatus()),
			),
			m.theme.Muted.Render("Delegates to lore skill progress record · Esc/n cancels"),
		}
	case progressActionRemoveSelect:
		topic := truncate(Sanitize(m.progressUI.pendingTopic, false), max(12, width-24))
		lines = []string{
			m.theme.PillAmber.Render("Remove topic") + " " + m.theme.RowPath.Render(
				fmt.Sprintf("[%d/%d] %s", m.progressUI.removeIdx+1, len(m.progress.Entries), topic),
			),
			m.theme.Muted.Render("j/k or Tab: choose · Enter: confirm · Esc: cancel"),
		}
	case progressActionRemoveConfirm:
		topic := truncate(Sanitize(m.progressUI.pendingTopic, false), max(12, width-24))
		lines = []string{
			m.theme.PillRose.Render("Confirm remove") + " " + m.theme.RowPath.Render(
				fmt.Sprintf("Remove saved topic %q? [y/N]", topic),
			),
			m.theme.Muted.Render("Delegates to lore skill progress remove · Esc/n cancels"),
		}
	case progressActionClearConfirm:
		count := len(m.progress.Entries)
		noun := "topics"
		if count == 1 {
			noun = "topic"
		}
		lines = []string{
			m.theme.PillRose.Render("Confirm clear") + " " + m.theme.RowPath.Render(
				fmt.Sprintf("Clear all %d saved %s? [y/N]", count, noun),
			),
			m.theme.Muted.Render("Delegates to lore skill progress clear --apply · Esc/n cancels"),
		}
	default:
		return ""
	}
	return strings.Join(append(lines, divider), "\n")
}
