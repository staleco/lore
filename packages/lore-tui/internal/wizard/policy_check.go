package wizard

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
)

const (
	policyCheckTimeout    = 10 * time.Second
	maxPolicySummaryBytes = 256 * 1024
)

// PolicySummary mirrors the sanitized JSON payload of `lore policy check --config PATH --json`.
type PolicySummary struct {
	Valid      bool   `json:"valid"`
	State      string `json:"state"`
	TotalDocs  int    `json:"totalDocs"`
	Categories []struct {
		Name     string `json:"name"`
		DocCount int    `json:"docCount"`
	} `json:"categories"`
	Adr struct {
		Directory  string `json:"directory"`
		Digits     int    `json:"digits"`
		BucketSize *int   `json:"bucketSize"`
		Next       struct {
			NextNumber          string `json:"nextNumber"`
			SuggestedPathPrefix string `json:"suggestedPathPrefix"`
		} `json:"next"`
	} `json:"adr"`
	ConventionsCount   int `json:"conventionsCount"`
	ExcludedPathsCount int `json:"excludedPathsCount"`
}

func sanitizeSingleLine(text string) string {
	var b strings.Builder
	b.Grow(len(text))
	for _, r := range text {
		if unicode.IsControl(r) || r == '\u2028' || r == '\u2029' {
			b.WriteRune('\uFFFD')
			continue
		}
		b.WriteRune(r)
	}
	return strings.TrimSpace(b.String())
}

// DecodePolicySummary validates and decodes a bounded `lore policy check --json` payload.
func DecodePolicySummary(raw []byte) (PolicySummary, error) {
	if len(raw) > maxPolicySummaryBytes {
		return PolicySummary{}, errors.New("policy check payload exceeds 256 KiB limit")
	}
	var summary PolicySummary
	if err := json.Unmarshal(raw, &summary); err != nil {
		return PolicySummary{}, fmt.Errorf("invalid policy check JSON: %w", err)
	}
	if !summary.Valid || summary.State != "verified" {
		return PolicySummary{}, errors.New("policy did not report verified status")
	}
	return summary, nil
}

// CheckPolicy validates a project policy offline by delegating to `lore policy check --json`.
func CheckPolicy(ctx context.Context, opts RunOptions, configPath string) (PolicySummary, error) {
	if err := ValidateConfigPath(configPath); err != nil {
		return PolicySummary{}, err
	}
	checkCtx, cancel := context.WithTimeout(ctx, policyCheckTimeout)
	defer cancel()

	out, err := runLoreCLI(checkCtx, opts, []string{
		"policy",
		"check",
		"--config",
		strings.TrimSpace(configPath),
		"--json",
	})
	if err != nil {
		return PolicySummary{}, errors.New(sanitizeSingleLine(err.Error()))
	}
	return DecodePolicySummary([]byte(out))
}

// ValidatePolicyWithCLI returns a Huh field validator that delegates live policy checks to Lore.
func ValidatePolicyWithCLI(ctx context.Context, opts RunOptions) func(string) error {
	return func(raw string) error {
		if err := ValidateConfigPath(raw); err != nil {
			return err
		}
		if opts.CLIScript == "" {
			return nil
		}
		_, err := CheckPolicy(ctx, opts, raw)
		return err
	}
}

// FormatPolicySummary renders a sanitized one-line summary for Step 3 confirmation.
func FormatPolicySummary(summary PolicySummary) string {
	dir := sanitizeSingleLine(summary.Adr.Directory)
	if dir == "" {
		dir = "decisions"
	}
	layout := "flat"
	if summary.Adr.BucketSize != nil && *summary.Adr.BucketSize > 0 {
		layout = fmt.Sprintf("bucket %d", *summary.Adr.BucketSize)
	}
	return fmt.Sprintf(
		"Policy: verified · %d docs · %d categories · ADR %s (%d digits, %s)",
		summary.TotalDocs,
		len(summary.Categories),
		dir,
		summary.Adr.Digits,
		layout,
	)
}
