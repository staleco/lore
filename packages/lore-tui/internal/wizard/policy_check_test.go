package wizard

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDecodeAndFormatPolicySummary(t *testing.T) {
	raw := []byte(`{
		"valid": true,
		"state": "verified",
		"totalDocs": 4,
		"categories": [
			{"name": "decisions", "docCount": 2},
			{"name": "guides", "docCount": 2}
		],
		"adr": {
			"directory": "decisions",
			"digits": 4,
			"bucketSize": null,
			"next": { "nextNumber": "0003", "suggestedPathPrefix": "decisions/0003-" }
		},
		"conventionsCount": 2,
		"excludedPathsCount": 0
	}`)
	summary, err := DecodePolicySummary(raw)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	line := FormatPolicySummary(summary)
	want := "Policy: verified · 4 docs · 2 categories · ADR decisions (4 digits, flat)"
	if line != want {
		t.Fatalf("FormatPolicySummary = %q, want %q", line, want)
	}

	bucket := 25
	summary.Adr.BucketSize = &bucket
	if got := FormatPolicySummary(summary); !strings.Contains(got, "bucket 25") {
		t.Fatalf("expected bucket size in summary, got %q", got)
	}

	if _, err := DecodePolicySummary([]byte(`{bad`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}
	if _, err := DecodePolicySummary([]byte(`{"valid":false,"state":"invalid"}`)); err == nil {
		t.Fatal("expected error for unverified status")
	}
	if _, err := DecodePolicySummary(bytes.Repeat([]byte("a"), maxPolicySummaryBytes+1)); err == nil {
		t.Fatal("expected error for oversized payload")
	}
}

func TestCheckPolicyDelegatesToLoreCLI(t *testing.T) {
	repoDir, policyPath := makeSyntheticCheckout(t)
	if err := os.WriteFile(
		filepath.Join(repoDir, "docs", "decisions", "0001-start.md"),
		[]byte("---\ntitle: Start\nstatus: accepted\n---\nBody.\n"),
		0o600,
	); err != nil {
		t.Fatal(err)
	}
	opts := RunOptions{CLIScript: repoCLIScript(t)}

	summary, err := CheckPolicy(context.Background(), opts, policyPath)
	if err != nil {
		t.Fatalf("CheckPolicy valid failed: %v", err)
	}
	if !summary.Valid || summary.TotalDocs != 1 || summary.Adr.Directory != "decisions" {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	formatted := FormatPolicySummary(summary)
	if strings.Contains(formatted, repoDir) {
		t.Fatalf("summary must not disclose workstation path: %q", formatted)
	}

	// Invalid JSON policy fails with sanitized error.
	badPath := filepath.Join(repoDir, "bad.json")
	if err := os.WriteFile(badPath, []byte(`{not json`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := CheckPolicy(context.Background(), opts, badPath); err == nil {
		t.Fatal("expected invalid JSON policy to fail")
	} else if strings.Contains(err.Error(), repoDir) {
		t.Fatalf("error must not disclose workstation path: %q", err.Error())
	}

	// Missing docsRoot directory fails via ValidatePolicyWithCLI.
	missingDocsPath := filepath.Join(repoDir, "missing-docs.json")
	rawPolicy, err := os.ReadFile(policyPath)
	if err != nil {
		t.Fatal(err)
	}
	broken := strings.Replace(string(rawPolicy), `"./docs"`, `"./no-such-docs"`, 1)
	if err := os.WriteFile(missingDocsPath, []byte(broken), 0o600); err != nil {
		t.Fatal(err)
	}
	validate := ValidatePolicyWithCLI(context.Background(), opts)
	if err := validate(missingDocsPath); err == nil {
		t.Fatal("expected missing docsRoot policy to fail validator")
	} else if strings.Contains(err.Error(), repoDir) {
		t.Fatalf("validator error must not disclose workstation path: %q", err.Error())
	}
}
