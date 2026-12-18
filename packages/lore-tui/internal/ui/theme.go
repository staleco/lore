package ui

import (
	"os"
	"strings"

	"charm.land/bubbles/v2/table"
	"charm.land/glamour/v2/ansi"
	"charm.land/glamour/v2/styles"
	"charm.land/lipgloss/v2"
)

// Palette holds Lore's brand tokens from site/styles.css:
// Illuminated Twilight (dark) and Archival Drafting Paper (light).
type Palette struct {
	Name         string
	Dark         bool
	NoColor      bool
	Canvas       string
	Surface      string
	Subtle       string
	Ink          string
	Body         string
	Muted        string
	Line         string
	LineStrong   string
	Cobalt       string
	CobaltTint   string
	CobaltBorder string
	Iris         string
	IrisTint     string
	Rose         string
	RoseTint     string
	Emerald      string
	EmeraldBg    string
	Amber        string
	AmberBg      string
}

var twilightPalette = Palette{
	Name:         "Twilight",
	Dark:         true,
	Canvas:       "#10121c",
	Surface:      "#171a28",
	Subtle:       "#262b3d",
	Ink:          "#f3f1ea",
	Body:         "#a4a29a",
	Muted:        "#84817a",
	Line:         "#262b3d",
	LineStrong:   "#3a4058",
	Cobalt:       "#6b93ff",
	CobaltTint:   "#172240",
	CobaltBorder: "#253461",
	Iris:         "#b094e8",
	IrisTint:     "#231a38",
	Rose:         "#f08ab0",
	RoseTint:     "#331727",
	Emerald:      "#4cd396",
	EmeraldBg:    "#142920",
	Amber:        "#f2b450",
	AmberBg:      "#2b2214",
}

var paperPalette = Palette{
	Name:         "Paper",
	Dark:         false,
	Canvas:       "#f6f3ec",
	Surface:      "#ffffff",
	Subtle:       "#ece8dd",
	Ink:          "#141726",
	Body:         "#5c5a54",
	Muted:        "#7c7970",
	Line:         "#ddd8cc",
	LineStrong:   "#c5bfaf",
	Cobalt:       "#2653d6",
	CobaltTint:   "#edf2fc",
	CobaltBorder: "#dce6fa",
	Iris:         "#7a56b8",
	IrisTint:     "#f3eefb",
	Rose:         "#d65c8a",
	RoseTint:     "#fdf0f5",
	Emerald:      "#1d7a52",
	EmeraldBg:    "#e6f5ee",
	Amber:        "#c9831a",
	AmberBg:      "#fbf2e1",
}

// Theme bundles Lip Gloss styles derived from a Lore Palette.
type Theme struct {
	Palette     Palette
	Brand       lipgloss.Style
	ReadOnly    lipgloss.Style
	PillCobalt  lipgloss.Style
	PillIris    lipgloss.Style
	PillEmerald lipgloss.Style
	PillAmber   lipgloss.Style
	PillRose    lipgloss.Style
	PillMuted   lipgloss.Style
	Pane        lipgloss.Style
	ActivePane  lipgloss.Style
	SelectedRow lipgloss.Style
	RowPath     lipgloss.Style
	RowTitle    lipgloss.Style
	Snippet     lipgloss.Style
	DocTitle    lipgloss.Style
	DocMeta     lipgloss.Style
	Divider     lipgloss.Style
	Muted       lipgloss.Style
	Error       lipgloss.Style
	Spinner     lipgloss.Style
}

// NoColorEnabled reports whether NO_COLOR is set in the process environment.
func NoColorEnabled() bool {
	_, set := os.LookupEnv("NO_COLOR")
	return set
}

// NewTheme builds a Theme for dark (Illuminated Twilight) or light (Archival Drafting Paper).
func NewTheme(dark bool, noColor bool) Theme {
	p := twilightPalette
	if !dark {
		p = paperPalette
	}
	p.NoColor = noColor
	if noColor {
		plain := lipgloss.NewStyle()
		bold := lipgloss.NewStyle().Bold(true)
		border := lipgloss.NewStyle().Border(lipgloss.NormalBorder())
		return Theme{
			Palette:     p,
			Brand:       bold.Padding(0, 1),
			ReadOnly:    plain.Padding(0, 1),
			PillCobalt:  plain.Padding(0, 1),
			PillIris:    plain.Padding(0, 1),
			PillEmerald: plain.Padding(0, 1),
			PillAmber:   plain.Padding(0, 1),
			PillRose:    plain.Padding(0, 1),
			PillMuted:   plain.Padding(0, 1),
			Pane:        border,
			ActivePane:  border,
			SelectedRow: bold,
			RowPath:     plain,
			RowTitle:    plain,
			Snippet:     plain,
			DocTitle:    bold,
			DocMeta:     plain,
			Divider:     plain,
			Muted:       plain,
			Error:       bold,
			Spinner:     plain,
		}
	}

	brandFg := p.Canvas
	if !dark {
		brandFg = "#ffffff"
	}
	return Theme{
		Palette: p,
		Brand: lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color(brandFg)).
			Background(lipgloss.Color(p.Cobalt)).
			Padding(0, 1),
		ReadOnly: lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color(p.Emerald)).
			Background(lipgloss.Color(p.EmeraldBg)).
			Padding(0, 1),
		PillCobalt: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Cobalt)).
			Background(lipgloss.Color(p.CobaltTint)).
			Padding(0, 1),
		PillIris: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Iris)).
			Background(lipgloss.Color(p.IrisTint)).
			Padding(0, 1),
		PillEmerald: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Emerald)).
			Background(lipgloss.Color(p.EmeraldBg)).
			Padding(0, 1),
		PillAmber: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Amber)).
			Background(lipgloss.Color(p.AmberBg)).
			Padding(0, 1),
		PillRose: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Rose)).
			Background(lipgloss.Color(p.RoseTint)).
			Padding(0, 1),
		PillMuted: lipgloss.NewStyle().
			Foreground(lipgloss.Color(p.Body)).
			Background(lipgloss.Color(p.Subtle)).
			Padding(0, 1),
		Pane: lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(lipgloss.Color(p.LineStrong)),
		ActivePane: lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(lipgloss.Color(p.Cobalt)),
		SelectedRow: lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color(p.Ink)).
			Background(lipgloss.Color(p.CobaltTint)),
		RowPath:  lipgloss.NewStyle().Foreground(lipgloss.Color(p.Ink)),
		RowTitle: lipgloss.NewStyle().Foreground(lipgloss.Color(p.Body)),
		Snippet:  lipgloss.NewStyle().Foreground(lipgloss.Color(p.Muted)),
		DocTitle: lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color(p.Ink)),
		DocMeta:  lipgloss.NewStyle().Foreground(lipgloss.Color(p.Body)),
		Divider:  lipgloss.NewStyle().Foreground(lipgloss.Color(p.LineStrong)),
		Muted:    lipgloss.NewStyle().Foreground(lipgloss.Color(p.Muted)),
		Error:    lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color(p.Rose)),
		Spinner:  lipgloss.NewStyle().Foreground(lipgloss.Color(p.Cobalt)),
	}
}

// StatusPill renders a frontmatter status using Lore's semantic palette.
func (t Theme) StatusPill(status string) string {
	clean := Sanitize(status, false)
	if clean == "" {
		return ""
	}
	switch strings.ToLower(clean) {
	case "accepted", "active", "verified", "implemented":
		return t.PillEmerald.Render(clean)
	case "proposed", "draft", "experimental":
		return t.PillAmber.Render(clean)
	case "deprecated", "rejected", "superseded":
		return t.PillRose.Render(clean)
	default:
		return t.PillMuted.Render(clean)
	}
}

// StatusDot renders a compact colored status indicator for list rows.
func (t Theme) StatusDot(status string) string {
	if t.Palette.NoColor {
		return "•"
	}
	switch strings.ToLower(status) {
	case "accepted", "active", "verified", "implemented":
		return lipgloss.NewStyle().Foreground(lipgloss.Color(t.Palette.Emerald)).Render("●")
	case "proposed", "draft", "experimental":
		return lipgloss.NewStyle().Foreground(lipgloss.Color(t.Palette.Amber)).Render("●")
	case "deprecated", "rejected", "superseded":
		return lipgloss.NewStyle().Foreground(lipgloss.Color(t.Palette.Rose)).Render("●")
	default:
		return lipgloss.NewStyle().Foreground(lipgloss.Color(t.Palette.Muted)).Render("◦")
	}
}

func strPtr(s string) *string { return &s }
func boolPtr(b bool) *bool    { return &b }

// GlamourStyle returns a Glamour v2 StyleConfig tuned to Lore's active palette.
func (t Theme) GlamourStyle() ansi.StyleConfig {
	if t.Palette.NoColor {
		return styles.NoTTYStyleConfig
	}
	cfg := styles.DarkStyleConfig
	if !t.Palette.Dark {
		cfg = styles.LightStyleConfig
	}
	p := t.Palette
	cfg.Document.Color = strPtr(p.Ink)
	cfg.Heading.Color = strPtr(p.Cobalt)
	cfg.Heading.Bold = boolPtr(true)
	cfg.H1.Color = strPtr(p.Cobalt)
	cfg.H1.BackgroundColor = strPtr(p.CobaltTint)
	cfg.H1.Bold = boolPtr(true)
	cfg.H2.Color = strPtr(p.Cobalt)
	cfg.H2.Bold = boolPtr(true)
	cfg.H3.Color = strPtr(p.Iris)
	cfg.H3.Bold = boolPtr(true)
	cfg.H4.Color = strPtr(p.Iris)
	cfg.BlockQuote.Color = strPtr(p.Iris)
	cfg.Link.Color = strPtr(p.Cobalt)
	cfg.Link.Underline = boolPtr(true)
	cfg.LinkText.Color = strPtr(p.Cobalt)
	cfg.Code.Color = strPtr(p.Rose)
	cfg.Code.BackgroundColor = strPtr(p.Surface)
	cfg.CodeBlock.BackgroundColor = strPtr(p.Surface)
	cfg.HorizontalRule.Color = strPtr(p.LineStrong)
	cfg.Strong.Color = strPtr(p.Ink)
	cfg.Strong.Bold = boolPtr(true)
	return cfg
}

// TableStyles returns bubbles/v2/table Styles tuned to Lore's active palette.
func (t Theme) TableStyles() table.Styles {
	s := table.DefaultStyles()
	if t.Palette.NoColor {
		s.Header = lipgloss.NewStyle().
			Bold(true).
			BorderStyle(lipgloss.NormalBorder()).
			BorderBottom(true).
			Padding(0, 1)
		s.Cell = lipgloss.NewStyle().Padding(0, 1)
		s.Selected = lipgloss.NewStyle().Bold(true).Reverse(true)
		return s
	}
	p := t.Palette
	s.Header = lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color(p.Ink)).
		BorderStyle(lipgloss.NormalBorder()).
		BorderForeground(lipgloss.Color(p.LineStrong)).
		BorderBottom(true).
		Padding(0, 1)
	s.Cell = lipgloss.NewStyle().
		Foreground(lipgloss.Color(p.Body)).
		Padding(0, 1)
	s.Selected = lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color(p.Ink)).
		Background(lipgloss.Color(p.CobaltTint))
	return s
}
