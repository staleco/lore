package debuglog

import (
	"io"
	"os"
	"time"

	"charm.land/lipgloss/v2"
	"charm.land/log/v2"
)

// Logger wraps charm.land/log/v2 for optional sanitized stderr diagnostics.
// Callers must only log lifecycle metadata (tool names, durations, statuses)
// and never raw paths, queries, policies or document text.
type Logger struct {
	inner *log.Logger
}

// New creates a stderr debug logger when enabled is true, or a silent no-op logger otherwise.
func New(enabled bool) *Logger {
	return NewWriter(os.Stderr, enabled)
}

// NewWriter creates a debug logger writing to w when enabled is true.
func NewWriter(w io.Writer, enabled bool) *Logger {
	if !enabled {
		return &Logger{}
	}
	logger := log.NewWithOptions(w, log.Options{
		Prefix:          "lore-tui",
		Level:           log.DebugLevel,
		ReportTimestamp: true,
		TimeFormat:      time.TimeOnly,
	})
	if _, noColor := os.LookupEnv("NO_COLOR"); !noColor {
		styles := log.DefaultStyles()
		styles.Prefix = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("#6b93ff"))
		styles.Levels[log.DebugLevel] = lipgloss.NewStyle().SetString("DBG").Bold(true).Foreground(lipgloss.Color("#b094e8"))
		styles.Levels[log.InfoLevel] = lipgloss.NewStyle().SetString("INF").Bold(true).Foreground(lipgloss.Color("#4cd396"))
		styles.Levels[log.WarnLevel] = lipgloss.NewStyle().SetString("WRN").Bold(true).Foreground(lipgloss.Color("#f2b450"))
		styles.Levels[log.ErrorLevel] = lipgloss.NewStyle().SetString("ERR").Bold(true).Foreground(lipgloss.Color("#f08ab0"))
		styles.Key = lipgloss.NewStyle().Foreground(lipgloss.Color("#84817a"))
		styles.Value = lipgloss.NewStyle().Foreground(lipgloss.Color("#f3f1ea"))
		logger.SetStyles(styles)
	}
	return &Logger{inner: logger}
}

func (l *Logger) Debug(msg string, keyvals ...any) {
	if l != nil && l.inner != nil {
		l.inner.Debug(msg, keyvals...)
	}
}

func (l *Logger) Info(msg string, keyvals ...any) {
	if l != nil && l.inner != nil {
		l.inner.Info(msg, keyvals...)
	}
}

func (l *Logger) Error(msg string, keyvals ...any) {
	if l != nil && l.inner != nil {
		l.inner.Error(msg, keyvals...)
	}
}
