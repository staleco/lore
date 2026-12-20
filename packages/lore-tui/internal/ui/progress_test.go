package ui

import (
	"bytes"
	"strings"
	"testing"
)

func TestDecodeProgressJSON(t *testing.T) {
	raw := []byte(`{
		"projectId": "atlas",
		"entries": [
			{"topic": "idempotency", "status": "completed", "updatedAt": "2026-12-19T18:00:00.000Z", "notes": "Checked ADR 0004"}
		]
	}`)
	report, err := DecodeProgressJSON(raw)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	if report.ProjectID != "atlas" || len(report.Entries) != 1 {
		t.Fatalf("unexpected report: %+v", report)
	}
	if report.Entries[0].Topic != "idempotency" || report.Entries[0].Status != "completed" {
		t.Fatalf("unexpected entry: %+v", report.Entries[0])
	}

	if _, err := DecodeProgressJSON([]byte("{invalid")); err == nil {
		t.Fatal("expected error for invalid JSON")
	}

	oversized := bytes.Repeat([]byte("a"), maxProgressBytes+1)
	if _, err := DecodeProgressJSON(oversized); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestFormatProgressMarkdownSanitizesAndOmitsWhenEmpty(t *testing.T) {
	if got := formatProgressMarkdown(nil); got != "" {
		t.Fatalf("expected empty markdown for nil entries, got %q", got)
	}

	md := formatProgressMarkdown([]ProgressEntry{
		{
			Topic:     "queues\x1b[31m",
			Status:    "in-progress",
			UpdatedAt: "2026-12-19T18:00:00.000Z",
			Notes:     "Read ADR 0004\x1b[0m",
		},
	})
	if !strings.Contains(md, "Saved learning progress (local, developer-owned)") {
		t.Fatalf("missing heading in progress markdown:\n%s", md)
	}
	if !strings.Contains(md, "2026-12-19") || !strings.Contains(md, "Read ADR 0004") {
		t.Fatalf("missing formatted date or notes:\n%s", md)
	}
	if strings.Contains(md, "\x1b") {
		t.Fatalf("ANSI escape leaked into formatted progress markdown:\n%s", md)
	}
}
