package ui

import "charm.land/bubbles/v2/key"

type keyMap struct {
	Up          key.Binding
	Down        key.Binding
	Open        key.Binding
	Pane        key.Binding
	Views       key.Binding
	Search      key.Binding
	Focus       key.Binding
	Template    key.Binding
	AdrTemplate key.Binding
	Audit       key.Binding
	Progress    key.Binding
	Category    key.Binding
	Adrs        key.Binding
	Theme       key.Binding
	Refresh     key.Binding
	Help        key.Binding
	Quit        key.Binding
}

func defaultKeys() keyMap {
	return keyMap{
		Up:          key.NewBinding(key.WithKeys("k", "up"), key.WithHelp("j/k", "navigate")),
		Down:        key.NewBinding(key.WithKeys("j", "down"), key.WithHelp("↓", "down")),
		Open:        key.NewBinding(key.WithKeys("enter"), key.WithHelp("enter", "open")),
		Pane:        key.NewBinding(key.WithKeys("tab"), key.WithHelp("tab", "pane")),
		Views:       key.NewBinding(key.WithKeys("1", "2", "3", "4"), key.WithHelp("1-4", "views")),
		Search:      key.NewBinding(key.WithKeys("/"), key.WithHelp("/", "search")),
		Focus:       key.NewBinding(key.WithKeys("f"), key.WithHelp("f", "skill focus")),
		Template:    key.NewBinding(key.WithKeys("e"), key.WithHelp("e", "template")),
		AdrTemplate: key.NewBinding(key.WithKeys("n"), key.WithHelp("n", "ADR template")),
		Audit:       key.NewBinding(key.WithKeys("d"), key.WithHelp("d", "audit findings")),
		Progress:    key.NewBinding(key.WithKeys("p", "d", "X"), key.WithHelp("p/d/X", "progress")),
		Category:    key.NewBinding(key.WithKeys("c"), key.WithHelp("c", "category")),
		Adrs:        key.NewBinding(key.WithKeys("a"), key.WithHelp("a", "ADRs")),
		Theme:       key.NewBinding(key.WithKeys("t"), key.WithHelp("t", "theme")),
		Refresh:     key.NewBinding(key.WithKeys("r"), key.WithHelp("r", "refresh")),
		Help:        key.NewBinding(key.WithKeys("?"), key.WithHelp("?", "help")),
		Quit:        key.NewBinding(key.WithKeys("q", "ctrl+c"), key.WithHelp("q", "quit")),
	}
}

func (k keyMap) ShortHelp() []key.Binding {
	return []key.Binding{k.Up, k.Open, k.Views, k.Search, k.Category, k.Theme, k.Help, k.Quit}
}

func (k keyMap) FullHelp() [][]key.Binding {
	return [][]key.Binding{
		{k.Up, k.Open, k.Pane, k.Views},
		{k.Search, k.Focus, k.Template, k.AdrTemplate, k.Audit, k.Progress, k.Category, k.Adrs},
		{k.Theme, k.Refresh, k.Help, k.Quit},
	}
}
