package wizard

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func repoCLIScript(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot resolve caller path")
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(file), "..", "..", "..", ".."))
	script := filepath.Join(root, "src", "cli", "main.ts")
	if _, err := os.Stat(script); err != nil {
		t.Fatalf("missing cli script %s: %v", script, err)
	}
	return script
}

func makeSyntheticCheckout(t *testing.T) (string, string) {
	t.Helper()
	dir := t.TempDir()
	docsDir := filepath.Join(dir, "docs")
	if err := os.MkdirAll(filepath.Join(docsDir, "decisions"), 0o755); err != nil {
		t.Fatal(err)
	}
	policy := `{
  "docsRoot": "./docs",
  "allowedExtensions": [".md"],
  "excludedPaths": [],
  "limits": {
    "maxDocBytes": 65536,
    "defaultListLimit": 10,
    "maxListLimit": 100,
    "defaultSearchLimit": 5,
    "maxSearchLimit": 20,
    "defaultMatchesPerFile": 2,
    "maxMatchesPerFile": 5,
    "maxLineSnippetChars": 120
  },
  "adr": { "directory": "decisions", "digits": 4, "bucketSize": null },
  "categories": { "decisions": "Decisions.", "root": "Root." },
  "conventions": ["Synthetic wizard fixture."]
}`
	policyPath := filepath.Join(dir, "lore.config.json")
	if err := os.WriteFile(policyPath, []byte(policy), 0o600); err != nil {
		t.Fatal(err)
	}
	return dir, policyPath
}

func TestValidateProjectIDAndBuildCLIArgs(t *testing.T) {
	if err := ValidateProjectID("atlas-2"); err != nil {
		t.Fatalf("expected valid ID, got %v", err)
	}
	for _, bad := range []string{"", "Atlas", "-atlas", "atlas-", "a_b", "bad id"} {
		if err := ValidateProjectID(bad); err == nil {
			t.Fatalf("expected invalid ID %q to fail", bad)
		}
	}

	args, err := BuildCLIArgs(Request{
		Action:     ActionAdd,
		ProjectID:  "atlas",
		ConfigPath: "/example/atlas/lore.config.json",
		Repos:      []string{"/example/atlas", "/example/dashboard"},
		ReadWrite:  false,
	})
	if err != nil {
		t.Fatalf("BuildCLIArgs add: %v", err)
	}
	joined := strings.Join(args, " ")
	if joined != "project add atlas --config /example/atlas/lore.config.json --repo /example/atlas --repo /example/dashboard" {
		t.Fatalf("unexpected add args: %s", joined)
	}

	linkArgs, err := BuildCLIArgs(Request{
		Action:    ActionLink,
		ProjectID: "atlas",
		Repos:     []string{"/example/dashboard"},
	})
	if err != nil {
		t.Fatalf("BuildCLIArgs link: %v", err)
	}
	if strings.Join(linkArgs, " ") != "link atlas --repo /example/dashboard" {
		t.Fatalf("unexpected link args: %v", linkArgs)
	}
}

func TestPrefillValidationAndInitialRequest(t *testing.T) {
	for _, valid := range []string{"", ActionAdd, ActionLink, " add "} {
		if err := ValidatePrefillAction(valid); err != nil {
			t.Fatalf("expected %q to be valid, got %v", valid, err)
		}
	}
	for _, bad := range []string{"remove", "edit", "ADD"} {
		if err := ValidatePrefillAction(bad); err == nil {
			t.Fatalf("expected invalid prefill action %q to fail", bad)
		}
	}

	def := InitialRequest(Prefill{})
	if def.Action != ActionAdd || def.ReadWrite || def.ProjectID != "" || len(def.Repos) != 0 {
		t.Fatalf("unexpected default initial request: %+v", def)
	}

	addReq := InitialRequest(Prefill{
		Action:     ActionAdd,
		ProjectID:  " atlas ",
		ConfigPath: " /example/atlas/lore.config.json ",
		Repos:      []string{" /example/atlas ", "", "   "},
	})
	if addReq.Action != ActionAdd || addReq.ProjectID != "atlas" ||
		addReq.ConfigPath != "/example/atlas/lore.config.json" ||
		len(addReq.Repos) != 1 || addReq.Repos[0] != "/example/atlas" || addReq.ReadWrite {
		t.Fatalf("unexpected add initial request: %+v", addReq)
	}

	linkReq := InitialRequest(Prefill{
		Action:    ActionLink,
		ProjectID: "atlas",
		Repos:     []string{"/example/dashboard"},
	})
	if linkReq.Action != ActionLink || linkReq.ProjectID != "atlas" ||
		len(linkReq.Repos) != 1 || linkReq.Repos[0] != "/example/dashboard" || linkReq.ReadWrite {
		t.Fatalf("unexpected link initial request: %+v", linkReq)
	}
}

func TestExecuteDelegatesToLoreRegistryInDisposableXDGHome(t *testing.T) {
	repoDir, policyPath := makeSyntheticCheckout(t)
	xdg, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(xdg, 0o700); err != nil {
		t.Fatal(err)
	}
	env := append(os.Environ(), "XDG_CONFIG_HOME="+xdg)

	out, err := Execute(context.Background(), RunOptions{
		CLIScript: repoCLIScript(t),
		Env:       env,
	}, Request{
		Action:     ActionAdd,
		ProjectID:  "atlas",
		ConfigPath: policyPath,
		Repos:      []string{repoDir},
		ReadWrite:  false,
	})
	if err != nil {
		t.Fatalf("Execute add failed: %v", err)
	}
	if !strings.Contains(out, "atlas") {
		t.Fatalf("expected confirmation mentioning atlas, got %q", out)
	}

	registryFile := filepath.Join(xdg, "lore", "projects.json")
	raw, err := os.ReadFile(registryFile)
	if err != nil {
		t.Fatalf("read disposable registry: %v", err)
	}
	if !strings.Contains(string(raw), `"id": "atlas"`) || !strings.Contains(string(raw), `"readOnly": true`) {
		t.Fatalf("unexpected registry contents: %s", string(raw))
	}
}
