package ui

import (
	"strings"
	"unicode"
)

func isBidiControl(r rune) bool {
	return (r >= 0x202A && r <= 0x202E) ||
		(r >= 0x2066 && r <= 0x2069) ||
		r == 0x061C || r == 0x200E || r == 0x200F
}

// Sanitize strips terminal control and bidi characters from untrusted text.
// When multiline is true, LF and horizontal tab are preserved for Markdown rendering.
func Sanitize(text string, multiline bool) string {
	var b strings.Builder
	b.Grow(len(text))
	for _, r := range text {
		if multiline && (r == '\n' || r == '\t') {
			b.WriteRune(r)
			continue
		}
		if unicode.IsControl(r) || isBidiControl(r) || r == '\u2028' || r == '\u2029' {
			b.WriteRune('\uFFFD')
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}
