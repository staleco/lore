package wizard

import (
	"charm.land/huh/v2"
	"charm.land/lipgloss/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/ui"
)

// LoreTheme adapts Lore's Illuminated Twilight (dark) and Archival Drafting Paper (light)
// palettes into a Charm Huh v2 form theme, respecting NO_COLOR.
func LoreTheme() huh.Theme {
	noColor := ui.NoColorEnabled()
	return huh.ThemeFunc(func(isDark bool) *huh.Styles {
		t := huh.ThemeBase(isDark)
		if noColor {
			return t
		}
		p := ui.NewTheme(isDark, false).Palette
		fgBtn := p.Canvas
		if !isDark {
			fgBtn = "#ffffff"
		}

		t.Focused.Base = t.Focused.Base.BorderForeground(lipgloss.Color(p.Cobalt))
		t.Focused.Card = t.Focused.Base
		t.Focused.Title = t.Focused.Title.Foreground(lipgloss.Color(p.Cobalt)).Bold(true)
		t.Focused.NoteTitle = t.Focused.NoteTitle.Foreground(lipgloss.Color(p.Iris)).Bold(true)
		t.Focused.Description = t.Focused.Description.Foreground(lipgloss.Color(p.Body))
		t.Focused.ErrorIndicator = t.Focused.ErrorIndicator.Foreground(lipgloss.Color(p.Rose))
		t.Focused.ErrorMessage = t.Focused.ErrorMessage.Foreground(lipgloss.Color(p.Rose))
		t.Focused.SelectSelector = t.Focused.SelectSelector.Foreground(lipgloss.Color(p.Cobalt)).Bold(true)
		t.Focused.Option = t.Focused.Option.Foreground(lipgloss.Color(p.Ink))
		t.Focused.SelectedOption = t.Focused.SelectedOption.Foreground(lipgloss.Color(p.Emerald)).Bold(true)
		t.Focused.TextInput.Prompt = t.Focused.TextInput.Prompt.Foreground(lipgloss.Color(p.Iris))
		t.Focused.TextInput.Text = t.Focused.TextInput.Text.Foreground(lipgloss.Color(p.Ink))
		t.Focused.TextInput.Placeholder = t.Focused.TextInput.Placeholder.Foreground(lipgloss.Color(p.Muted))
		t.Focused.FocusedButton = t.Focused.FocusedButton.
			Foreground(lipgloss.Color(fgBtn)).
			Background(lipgloss.Color(p.Cobalt)).
			Bold(true)
		t.Focused.BlurredButton = t.Focused.BlurredButton.
			Foreground(lipgloss.Color(p.Body)).
			Background(lipgloss.Color(p.Subtle))

		t.Blurred.Base = t.Blurred.Base.BorderForeground(lipgloss.Color(p.LineStrong))
		t.Blurred.Title = t.Blurred.Title.Foreground(lipgloss.Color(p.Body))
		t.Blurred.Description = t.Blurred.Description.Foreground(lipgloss.Color(p.Muted))
		t.Blurred.TextInput.Text = t.Blurred.TextInput.Text.Foreground(lipgloss.Color(p.Body))
		return t
	})
}
