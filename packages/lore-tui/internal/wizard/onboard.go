package wizard

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"charm.land/huh/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/debuglog"
)

const (
	ActionAdd  = "add"
	ActionLink = "link"
)

var projectIDPattern = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$`)

// Request captures the developer's validated choices from the Huh onboarding wizard.
type Request struct {
	Action     string
	ProjectID  string
	ConfigPath string
	Repos      []string
	ReadWrite  bool
}

// Prefill carries optional read-only assisted-discovery defaults into RunOnboard.
type Prefill struct {
	Action     string
	ProjectID  string
	ConfigPath string
	Repos      []string
}

// RunOptions configures how the onboarding wizard delegates writes to Lore's CLI.
type RunOptions struct {
	NodeBin   string
	CLIScript string
	Env       []string
	Stdout    io.Writer
	Stderr    io.Writer
	Logger    *debuglog.Logger
	Prefill   Prefill
}

// ValidatePrefillAction accepts empty, "add", or "link" prefill actions.
func ValidatePrefillAction(action string) error {
	switch strings.TrimSpace(action) {
	case "", ActionAdd, ActionLink:
		return nil
	default:
		return fmt.Errorf("use %q or %q", ActionAdd, ActionLink)
	}
}

// InitialRequest normalizes optional prefill values while preserving read-only defaults.
func InitialRequest(prefill Prefill) Request {
	action := ActionAdd
	if strings.TrimSpace(prefill.Action) == ActionLink {
		action = ActionLink
	}
	var repos []string
	for _, repo := range prefill.Repos {
		if trimmed := strings.TrimSpace(repo); trimmed != "" {
			repos = append(repos, trimmed)
		}
	}
	return Request{
		Action:     action,
		ProjectID:  strings.TrimSpace(prefill.ProjectID),
		ConfigPath: strings.TrimSpace(prefill.ConfigPath),
		Repos:      repos,
		ReadWrite:  false,
	}
}

// ValidateProjectID enforces Lore's 1-64 lowercase alphanumeric + internal hyphen ID rule.
func ValidateProjectID(id string) error {
	trimmed := strings.TrimSpace(id)
	if !projectIDPattern.MatchString(trimmed) {
		return errors.New("use 1-64 lowercase ASCII letters, digits or internal hyphens")
	}
	return nil
}

// ValidateConfigPath checks that a policy path is an absolute existing regular file.
func ValidateConfigPath(raw string) error {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !filepath.IsAbs(trimmed) || strings.ContainsRune(trimmed, 0) {
		return errors.New("provide an absolute path to lore.config.json")
	}
	info, err := os.Stat(trimmed)
	if err != nil || !info.Mode().IsRegular() {
		return errors.New("policy file does not exist or is not a regular file")
	}
	return nil
}

// ParseRepoPaths splits comma- or newline-separated repository paths cleanly.
func ParseRepoPaths(raw string) []string {
	var out []string
	for _, field := range strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == '\n' || r == '\r'
	}) {
		if trimmed := strings.TrimSpace(field); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

// ValidateRepoPaths ensures supplied repository paths are absolute existing directories.
func ValidateRepoPaths(raw string, required bool) error {
	repos := ParseRepoPaths(raw)
	if required && len(repos) == 0 {
		return errors.New("provide at least one absolute checkout directory")
	}
	for _, repo := range repos {
		if !filepath.IsAbs(repo) || strings.ContainsRune(repo, 0) {
			return fmt.Errorf("checkout path must be absolute: %s", repo)
		}
		info, err := os.Stat(repo)
		if err != nil || !info.IsDir() {
			return fmt.Errorf("checkout directory does not exist: %s", repo)
		}
	}
	return nil
}

// BuildCLIArgs converts a validated Request into exact arguments for Lore's own CLI.
func BuildCLIArgs(req Request) ([]string, error) {
	if err := ValidateProjectID(req.ProjectID); err != nil {
		return nil, err
	}
	id := strings.TrimSpace(req.ProjectID)
	switch req.Action {
	case ActionAdd:
		cfg := strings.TrimSpace(req.ConfigPath)
		if cfg == "" || !filepath.IsAbs(cfg) {
			return nil, errors.New("config path must be absolute")
		}
		args := []string{"project", "add", id, "--config", cfg}
		for _, repo := range req.Repos {
			if !filepath.IsAbs(repo) {
				return nil, fmt.Errorf("repo path must be absolute: %s", repo)
			}
			args = append(args, "--repo", repo)
		}
		if req.ReadWrite {
			args = append(args, "--read-write")
		}
		return args, nil
	case ActionLink:
		if len(req.Repos) == 0 {
			return nil, errors.New("link requires at least one repo path")
		}
		args := []string{"link", id}
		for _, repo := range req.Repos {
			if !filepath.IsAbs(repo) {
				return nil, fmt.Errorf("repo path must be absolute: %s", repo)
			}
			args = append(args, "--repo", repo)
		}
		return args, nil
	default:
		return nil, fmt.Errorf("unsupported wizard action: %s", req.Action)
	}
}

// PreviewCommand renders the human-readable command preview for explicit confirmation.
func PreviewCommand(req Request) string {
	args, err := BuildCLIArgs(req)
	if err != nil {
		return ""
	}
	quoted := make([]string, 0, len(args)+1)
	quoted = append(quoted, "lore")
	for _, a := range args {
		if strings.ContainsAny(a, " \t'\"") {
			quoted = append(quoted, fmt.Sprintf("%q", a))
		} else {
			quoted = append(quoted, a)
		}
	}
	return strings.Join(quoted, " ")
}

func runLoreCLI(ctx context.Context, opts RunOptions, cliArgs []string) (string, error) {
	if opts.CLIScript == "" || !filepath.IsAbs(opts.CLIScript) {
		return "", errors.New("cli script must be an absolute path")
	}
	nodeBin := opts.NodeBin
	if nodeBin == "" {
		nodeBin = "node"
	}
	args := append([]string{opts.CLIScript}, cliArgs...)
	cmd := exec.CommandContext(ctx, nodeBin, args...)
	if len(opts.Env) > 0 {
		cmd.Env = opts.Env
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return "", errors.New(msg)
	}
	return strings.TrimSpace(stdout.String()), nil
}

// Execute delegates registry initialization and updates exclusively to Lore's Node CLI.
func Execute(ctx context.Context, opts RunOptions, req Request) (string, error) {
	cliArgs, err := BuildCLIArgs(req)
	if err != nil {
		return "", err
	}
	opts.Logger.Debug("wizard delegating init")
	if _, err := runLoreCLI(ctx, opts, []string{"init", "--registry-only"}); err != nil {
		opts.Logger.Error("wizard init failed")
		return "", err
	}
	opts.Logger.Debug("wizard delegating action", "action", req.Action)
	out, err := runLoreCLI(ctx, opts, cliArgs)
	if err != nil {
		opts.Logger.Error("wizard action failed", "action", req.Action)
		return "", err
	}
	opts.Logger.Info("wizard action completed", "action", req.Action)
	return out, nil
}

// RunOnboard executes the interactive Huh v2 onboarding/linking flow.
func RunOnboard(ctx context.Context, opts RunOptions) error {
	stdout := opts.Stdout
	if stdout == nil {
		stdout = os.Stdout
	}
	theme := LoreTheme()

	initial := InitialRequest(opts.Prefill)
	action := initial.Action
	projectID := initial.ProjectID
	configPath := initial.ConfigPath
	reposRaw := strings.Join(initial.Repos, ", ")
	readWrite := false
	confirm := false
	prefilled := opts.Prefill.Action != "" || projectID != "" || configPath != "" || len(initial.Repos) > 0
	opts.Logger.Debug("wizard initialized", "prefilled", prefilled, "action", action)

	step1 := huh.NewForm(
		huh.NewGroup(
			huh.NewSelect[string]().
				Title("Lore project onboarding").
				Description("Choose an action. All writes are delegated to Lore's atomic registry CLI.").
				Options(
					huh.NewOption("Register a new project (project add)", ActionAdd),
					huh.NewOption("Link checkouts to an existing project (link)", ActionLink),
				).
				Value(&action),
			huh.NewInput().
				Title("Project ID").
				Description("1-64 lowercase ASCII letters, digits or internal hyphens (e.g. atlas).").
				Placeholder("atlas").
				Validate(ValidateProjectID).
				Value(&projectID),
		),
	).WithTheme(theme)

	if err := step1.RunWithContext(ctx); err != nil {
		if errors.Is(err, huh.ErrUserAborted) {
			fmt.Fprintln(stdout, "Onboarding canceled. Registry unchanged.")
			return nil
		}
		return err
	}

	var detailFields []huh.Field
	if action == ActionAdd {
		detailFields = append(detailFields,
			huh.NewInput().
				Title("Project policy path").
				Description("Absolute path to lore.config.json outside the served docs tree.").
				Placeholder("/example/atlas/lore.config.json").
				Validate(ValidatePolicyWithCLI(ctx, opts)).
				Value(&configPath),
			huh.NewInput().
				Title("Checkout paths to link (optional)").
				Description("Comma-separated absolute directories to associate with this project.").
				Placeholder("/example/atlas, /example/dashboard").
				Validate(func(v string) error { return ValidateRepoPaths(v, false) }).
				Value(&reposRaw),
			huh.NewSelect[bool]().
				Title("Access mode preference").
				Description("New registrations default to read-only. Writes also require --read-write at launch.").
				Options(
					huh.NewOption("Read-only (recommended)", false),
					huh.NewOption("Read-write (explicit preference)", true),
				).
				Value(&readWrite),
		)
	} else {
		detailFields = append(detailFields,
			huh.NewInput().
				Title("Checkout paths to link").
				Description("Comma-separated absolute directories to link to this project.").
				Placeholder("/example/dashboard").
				Validate(func(v string) error { return ValidateRepoPaths(v, true) }).
				Value(&reposRaw),
		)
	}

	step2 := huh.NewForm(huh.NewGroup(detailFields...)).WithTheme(theme)
	if err := step2.RunWithContext(ctx); err != nil {
		if errors.Is(err, huh.ErrUserAborted) {
			fmt.Fprintln(stdout, "Onboarding canceled. Registry unchanged.")
			return nil
		}
		return err
	}

	req := Request{
		Action:     action,
		ProjectID:  strings.TrimSpace(projectID),
		ConfigPath: strings.TrimSpace(configPath),
		Repos:      ParseRepoPaths(reposRaw),
		ReadWrite:  readWrite,
	}
	preview := PreviewCommand(req)
	noteDesc := fmt.Sprintf("Lore will initialize your private registry (if needed) and run:\n\n  %s", preview)
	if action == ActionAdd && opts.CLIScript != "" {
		summary, err := CheckPolicy(ctx, opts, req.ConfigPath)
		if err != nil {
			return err
		}
		noteDesc = FormatPolicySummary(summary) + "\n\n" + noteDesc
	}

	step3 := huh.NewForm(
		huh.NewGroup(
			huh.NewNote().
				Title("Preview registry update").
				Description(noteDesc),
			huh.NewConfirm().
				Title("Apply this registry update?").
				Affirmative("Apply").
				Negative("Cancel").
				Value(&confirm),
		),
	).WithTheme(theme)

	if err := step3.RunWithContext(ctx); err != nil {
		if errors.Is(err, huh.ErrUserAborted) {
			fmt.Fprintln(stdout, "Onboarding canceled. Registry unchanged.")
			return nil
		}
		return err
	}
	if !confirm {
		fmt.Fprintln(stdout, "Onboarding canceled. Registry unchanged.")
		return nil
	}

	out, err := Execute(ctx, opts, req)
	if err != nil {
		return err
	}
	fmt.Fprintln(stdout, out)
	return nil
}
