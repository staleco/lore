package ui

import (
	"errors"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
)

func sampleSkillsService() *fakeService {
	svc := sampleService()
	svc.prompts = []mcp.PromptInfo{
		{Name: "onboard", Description: "Orient a developer to this project."},
		{Name: "learn", Description: "Teach one concept grounded in project docs."},
		{Name: "review", Description: "Compare local changes against project decisions."},
	}
	svc.promptBodies = map[string]string{
		"onboard": "# /onboard\n\nBound project context (read-only)\n\n- Visible documents: 2",
		"learn":   "# /learn\n\nPractice one concept in context.",
		"review":  "# /review\n\nCheck changes against accepted ADRs.\x1b[31m",
	}
	return svc
}

func TestSkillsViewLoadsNavigatesAndAppliesFocus(t *testing.T) {
	svc := sampleSkillsService()
	m := NewModelWithTheme(svc, NewTheme(true, true))
	next, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = next.(Model)

	// Switch to 4 Skills view and resolve prompts/list + prompts/get.
	next, cmd := m.Update(tea.KeyPressMsg{Code: '4', Text: "4"})
	m = next.(Model)
	if m.mode != modeSkills {
		t.Fatalf("expected modeSkills, got %v", m.mode)
	}
	if cmd == nil {
		t.Fatal("expected async prompts load command")
	}
	listed, err := svc.ListPrompts()
	if err != nil {
		t.Fatal(err)
	}
	next, cmd = m.Update(promptsListedMsg{prompts: listed.Prompts})
	m = next.(Model)
	if cmd == nil {
		t.Fatal("expected prompts/get command for first skill")
	}
	next, _ = m.Update(cmd())
	m = next.(Model)
	if svc.lastPrompt != "onboard" {
		t.Fatalf("expected initial skill onboard, got %q", svc.lastPrompt)
	}

	view := m.View().Content
	if !strings.Contains(view, "4 Skills") || !strings.Contains(view, "/onboard") {
		t.Fatalf("expected skills tab and onboard prompt in view:\n%s", view)
	}

	// Move down to learn, then review (verify ANSI sanitization).
	next, cmd = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = next.(Model)
	next, _ = m.Update(m.loadSelectedPrompt()())
	m = next.(Model)
	if svc.lastPrompt != "learn" {
		t.Fatalf("expected learn after j, got %q", svc.lastPrompt)
	}

	next, _ = m.Update(tea.KeyPressMsg{Code: 'j', Text: "j"})
	m = next.(Model)
	next, _ = m.Update(m.loadSelectedPrompt()())
	m = next.(Model)
	if svc.lastPrompt != "review" {
		t.Fatalf("expected review after second j, got %q", svc.lastPrompt)
	}
	if strings.Contains(m.skillViewport.View(), "\x1b[31m") {
		t.Fatal("raw ANSI escape sequence leaked into skill viewport")
	}

	// Press f, type focus, and press Enter.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'f', Text: "f"})
	m = next.(Model)
	if !m.skillEditing {
		t.Fatal("expected skillEditing true after pressing f")
	}
	m.skillFocusInput.SetValue("staged")
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEnter})
	m = next.(Model)
	if m.skillEditing {
		t.Fatal("expected skillEditing false after enter")
	}
	if m.skillFocus != "staged" {
		t.Fatalf("expected skillFocus staged, got %q", m.skillFocus)
	}
	next, _ = m.Update(m.loadSelectedPrompt()())
	m = next.(Model)
	if svc.lastFocus != "staged" {
		t.Fatalf("expected GetPrompt called with focus staged, got %q", svc.lastFocus)
	}
	if !strings.Contains(m.View().Content, "focus: staged") {
		t.Fatalf("expected focus pill in view:\n%s", m.View().Content)
	}

	// Press f then Esc to clear focus.
	next, _ = m.Update(tea.KeyPressMsg{Code: 'f', Text: "f"})
	m = next.(Model)
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = next.(Model)
	if m.skillFocus != "" {
		t.Fatalf("expected skillFocus cleared on esc, got %q", m.skillFocus)
	}

	// Esc outside editing returns to browse view.
	next, _ = m.Update(tea.KeyPressMsg{Code: tea.KeyEscape})
	m = next.(Model)
	if m.mode != modeBrowse {
		t.Fatalf("expected modeBrowse after esc, got %v", m.mode)
	}
}

func TestSkillsViewSurfacesErrorsCleanly(t *testing.T) {
	svc := sampleSkillsService()
	svc.promptErr = errors.New("prompt error\x1b[31m")
	m := NewModelWithTheme(svc, NewTheme(true, true))
	next, _ := m.Update(promptsListedMsg{err: svc.promptErr})
	m = next.(Model)
	if m.errMsg == "" || strings.Contains(m.errMsg, "\x1b") {
		t.Fatalf("expected sanitized errMsg, got %q", m.errMsg)
	}
}
