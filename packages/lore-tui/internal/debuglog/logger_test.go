package debuglog

import (
	"bytes"
	"strings"
	"testing"
)

func TestLoggerNoOpWhenDisabled(t *testing.T) {
	var buf bytes.Buffer
	l := NewWriter(&buf, false)
	l.Debug("mcp start", "mode", "read-only")
	l.Info("mcp ready")
	l.Error("mcp failed")
	if buf.Len() != 0 {
		t.Fatalf("expected no output when disabled, got %q", buf.String())
	}
}

func TestLoggerWritesSanitizedEventsWhenEnabled(t *testing.T) {
	var buf bytes.Buffer
	l := NewWriter(&buf, true)
	l.Debug("mcp tool", "tool", "describe_docs", "ok", true)
	out := buf.String()
	if !strings.Contains(out, "lore-tui") || !strings.Contains(out, "describe_docs") {
		t.Fatalf("expected structured log entry, got %q", out)
	}
}
