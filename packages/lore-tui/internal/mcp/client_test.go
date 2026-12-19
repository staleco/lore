package mcp

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func repoServerScript(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot resolve caller path")
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(file), "..", "..", "..", ".."))
	script := filepath.Join(root, "src", "mcp", "server.ts")
	if _, err := os.Stat(script); err != nil {
		t.Fatalf("missing server script %s: %v", script, err)
	}
	return script
}

func makeSyntheticProject(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	docsDir := filepath.Join(dir, "docs")
	decisionsDir := filepath.Join(docsDir, "decisions")
	if err := os.MkdirAll(decisionsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	policy := `{
  "docsRoot": "./docs",
  "allowedExtensions": [".md"],
  "excludedPaths": [],
  "limits": {
    "maxDocBytes": 65536,
    "defaultListLimit": 20,
    "maxListLimit": 100,
    "defaultSearchLimit": 10,
    "maxSearchLimit": 20,
    "defaultMatchesPerFile": 3,
    "maxMatchesPerFile": 5,
    "maxLineSnippetChars": 120
  },
  "adr": {
    "directory": "decisions",
    "digits": 4,
    "bucketSize": null
  },
  "categories": {
    "decisions": "Synthetic decisions.",
    "root": "Synthetic root."
  },
  "conventions": ["Synthetic test project."]
}`
	policyPath := filepath.Join(dir, "lore.config.json")
	if err := os.WriteFile(policyPath, []byte(policy), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(
		filepath.Join(docsDir, "overview.md"),
		[]byte("---\ntitle: Atlas overview\nstatus: accepted\n---\n\n# Atlas\n\nSynthetic queue design.\n"),
		0o600,
	); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(
		filepath.Join(decisionsDir, "0001-queue.md"),
		[]byte("---\nnumber: '0001'\ntitle: Use retry queue\nstatus: accepted\n---\n\n# Retry queue\n"),
		0o600,
	); err != nil {
		t.Fatal(err)
	}
	return policyPath
}

func TestBuildServerArgsAlwaysEnforcesReadOnly(t *testing.T) {
	args, err := buildServerArgs(LaunchOptions{
		ServerScript: "/example/lore/src/mcp/server.ts",
		Config:       "/example/atlas/lore.config.json",
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	last := args[len(args)-1]
	if last != "--read-only" {
		t.Fatalf("expected final flag --read-only, got %v", args)
	}
	if _, err := buildServerArgs(LaunchOptions{
		ServerScript: "/example/lore/src/mcp/server.ts",
		Workspace:    "/example/atlas",
		Config:       "/example/atlas/lore.config.json",
	}); err == nil {
		t.Fatal("expected error when both workspace and config are set")
	}
}

func TestClientReadOnlyToolsAndCleanClose(t *testing.T) {
	policyPath := makeSyntheticProject(t)
	client, err := Start(context.Background(), LaunchOptions{
		ServerScript: repoServerScript(t),
		Config:       policyPath,
	})
	if err != nil {
		t.Fatalf("start mcp client: %v", err)
	}
	defer func() {
		if err := client.Close(); err != nil {
			t.Errorf("close client: %v", err)
		}
	}()

	desc, err := client.Describe()
	if err != nil {
		t.Fatalf("describe: %v", err)
	}
	if !desc.ReadOnly {
		t.Fatal("expected read-only session")
	}
	if desc.TotalDocs != 2 {
		t.Fatalf("expected 2 docs, got %d", desc.TotalDocs)
	}

	listed, err := client.List("", "", 20)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if listed.TotalMatched != 2 {
		t.Fatalf("expected 2 listed docs, got %d", listed.TotalMatched)
	}

	found, err := client.Search("queue", "", "", 10)
	if err != nil {
		t.Fatalf("search: %v", err)
	}
	if found.TotalMatchedFiles < 1 {
		t.Fatalf("expected search hit, got %+v", found)
	}

	doc, err := client.Read("overview.md")
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if !strings.Contains(doc.Content, "Synthetic queue design.") {
		t.Fatalf("unexpected doc content: %q", doc.Content)
	}

	next, err := client.NextAdr()
	if err != nil {
		t.Fatalf("next adr: %v", err)
	}
	if next.NextNumber != "0002" {
		t.Fatalf("expected next ADR 0002, got %s", next.NextNumber)
	}

	prompts, err := client.ListPrompts()
	if err != nil {
		t.Fatalf("list prompts: %v", err)
	}
	if len(prompts.Prompts) != 3 {
		t.Fatalf("expected 3 prompts, got %d", len(prompts.Prompts))
	}

	review, err := client.GetPrompt("review", "staged")
	if err != nil {
		t.Fatalf("get prompt: %v", err)
	}
	if len(review.Messages) != 1 {
		t.Fatalf("expected 1 prompt message, got %d", len(review.Messages))
	}
	text := review.Messages[0].Content.Text
	if !strings.Contains(text, "## Requested focus") || !strings.Contains(text, "- staged") {
		t.Fatalf("expected focus section in prompt text: %q", text)
	}
	if !strings.Contains(text, "Synthetic test project.") {
		t.Fatalf("expected bound project convention in prompt text: %q", text)
	}
	if strings.Contains(text, "Synthetic queue design.") {
		t.Fatalf("prompt text must not disclose document bodies: %q", text)
	}

	if err := client.Close(); err != nil {
		t.Fatalf("close client: %v", err)
	}
}

func TestStartFailsClosedOnMissingPolicy(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "missing.json")
	_, err := Start(context.Background(), LaunchOptions{
		ServerScript: repoServerScript(t),
		Config:       missing,
	})
	if err == nil {
		t.Fatal("expected startup error for missing policy")
	}
}
