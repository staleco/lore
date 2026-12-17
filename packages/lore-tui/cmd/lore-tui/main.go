package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	tea "charm.land/bubbletea/v2"
	"github.com/staleco/lore/packages/lore-tui/internal/mcp"
	"github.com/staleco/lore/packages/lore-tui/internal/ui"
)

func main() {
	var opts mcp.LaunchOptions
	flag.StringVar(&opts.NodeBin, "node-bin", "node", "Path to Node.js executable")
	flag.StringVar(&opts.ServerScript, "server-script", "", "Absolute path to Lore MCP server.ts")
	flag.StringVar(&opts.Workspace, "workspace", "", "Absolute linked workspace path")
	flag.StringVar(&opts.Config, "config", "", "Absolute path to lore.config.json")
	flag.StringVar(&opts.Root, "root", "", "Optional absolute docs root (requires --config)")
	flag.Parse()

	if flag.NArg() > 0 {
		fmt.Fprintln(os.Stderr, "Unexpected positional arguments.")
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	client, err := mcp.Start(ctx, opts)
	if err != nil {
		fmt.Fprintf(os.Stderr, "lore-tui: %v\n", err)
		os.Exit(1)
	}
	defer func() {
		_ = client.Close()
	}()

	program := tea.NewProgram(ui.NewModel(client), tea.WithContext(ctx))
	if _, err := program.Run(); err != nil {
		fmt.Fprintf(os.Stderr, "lore-tui: %v\n", err)
		os.Exit(1)
	}
}
