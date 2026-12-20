package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/debuglog"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
	"github.com/staleco/lore/packages/lore-tui/internal/ui"
	"github.com/staleco/lore/packages/lore-tui/internal/wizard"
)

func main() {
	var (
		mode          string
		cliScript     string
		projectID     string
		prefillAction string
		prefillID     string
		prefillConfig string
		prefillRepo   string
		debug         bool
		opts          mcp.LaunchOptions
	)
	flag.StringVar(&mode, "mode", "browse", "TUI mode: browse or onboard")
	flag.StringVar(&opts.NodeBin, "node-bin", "node", "Path to Node.js executable")
	flag.StringVar(&opts.ServerScript, "server-script", "", "Absolute path to Lore MCP server.ts")
	flag.StringVar(&cliScript, "cli-script", "", "Absolute path to Lore CLI main.ts (onboard or read-only progress)")
	flag.StringVar(&projectID, "project", "", "Optional registered project ID for read-only progress in browse mode")
	flag.StringVar(&prefillAction, "prefill-action", "", "Optional onboard prefill action: add or link")
	flag.StringVar(&prefillID, "prefill-id", "", "Optional onboard prefill project ID")
	flag.StringVar(&prefillConfig, "prefill-config", "", "Optional onboard prefill policy path")
	flag.StringVar(&prefillRepo, "prefill-repo", "", "Optional onboard prefill checkout directory")
	flag.StringVar(&opts.Workspace, "workspace", "", "Absolute linked workspace path")
	flag.StringVar(&opts.Config, "config", "", "Absolute path to lore.config.json")
	flag.StringVar(&opts.Root, "root", "", "Optional absolute docs root (requires --config)")
	flag.BoolVar(&debug, "debug", false, "Emit sanitized Charm debug logs to stderr")
	flag.Parse()

	if flag.NArg() > 0 {
		fmt.Fprintln(os.Stderr, "Unexpected positional arguments.")
		os.Exit(2)
	}

	hasPrefill := prefillAction != "" || prefillID != "" || prefillConfig != "" || prefillRepo != ""
	if hasPrefill && mode != "onboard" {
		fmt.Fprintln(os.Stderr, "Prefill flags are only supported with --mode onboard.")
		os.Exit(2)
	}
	if projectID != "" && mode != "browse" {
		fmt.Fprintln(os.Stderr, "--project is only supported with --mode browse.")
		os.Exit(2)
	}
	if err := wizard.ValidatePrefillAction(prefillAction); err != nil {
		fmt.Fprintf(os.Stderr, "Invalid --prefill-action: %v\n", err)
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	logger := debuglog.New(debug)

	switch mode {
	case "onboard":
		var repos []string
		if prefillRepo != "" {
			repos = []string{prefillRepo}
		}
		err := wizard.RunOnboard(ctx, wizard.RunOptions{
			NodeBin:   opts.NodeBin,
			CLIScript: cliScript,
			Logger:    logger,
			Prefill: wizard.Prefill{
				Action:     prefillAction,
				ProjectID:  prefillID,
				ConfigPath: prefillConfig,
				Repos:      repos,
			},
		})
		if err != nil {
			fmt.Fprintf(os.Stderr, "lore-tui: %v\n", err)
			os.Exit(1)
		}
	case "browse":
		opts.Logger = logger
		client, err := mcp.Start(ctx, opts)
		if err != nil {
			fmt.Fprintf(os.Stderr, "lore-tui: %v\n", err)
			os.Exit(1)
		}
		defer func() {
			_ = client.Close()
		}()

		progressStore := ui.NewCLIProgressStore(opts.NodeBin, cliScript, opts.Workspace, projectID)
		templateLoader := ui.NewCLITemplateLoader(opts.NodeBin, cliScript, opts.Workspace, projectID)
		diagLoader := ui.NewCLIDiagnosticsLoader(opts.NodeBin, cliScript, opts.Workspace, projectID, opts.Config, opts.Root)
		adrTemplateLoader := ui.NewCLIAdrTemplateLoader(opts.NodeBin, cliScript, opts.Workspace, projectID)
		auditLoader := ui.NewCLIAuditLoader(opts.NodeBin, cliScript, opts.Workspace, projectID, opts.Config, opts.Root)

		program := tea.NewProgram(
			ui.NewModelWithProgressStore(client, progressStore).
				WithTemplateLoader(templateLoader).
				WithDiagnosticsLoader(diagLoader).
				WithAdrTemplateLoader(adrTemplateLoader).
				WithAuditLoader(auditLoader),
			tea.WithContext(ctx),
		)
		if _, err := program.Run(); err != nil {
			fmt.Fprintf(os.Stderr, "lore-tui: %v\n", err)
			os.Exit(1)
		}
	default:
		fmt.Fprintf(os.Stderr, "Unsupported --mode %q. Use browse or onboard.\n", mode)
		os.Exit(2)
	}
}
