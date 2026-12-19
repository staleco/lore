package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/staleco/lore/packages/lore-tui/internal/debuglog"
)

const (
	protocolVersion = "2025-06-18"
	maxFrameBytes   = 8 * 1024 * 1024
	maxStderrBytes  = 4096
	shutdownWait    = 2 * time.Second
)

// LaunchOptions configures how the TUI spawns Lore's read-only stdio MCP server.
type LaunchOptions struct {
	NodeBin      string
	ServerScript string
	Workspace    string
	Config       string
	Root         string
	Logger       *debuglog.Logger
}

type rpcRequest struct {
	JSONRPC string `json:"jsonrpc"`
	ID      *int   `json:"id,omitempty"`
	Method  string `json:"method"`
	Params  any    `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      *int            `json:"id,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type toolCallResult struct {
	Content []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
	IsError bool `json:"isError"`
}

type boundedBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *boundedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	remaining := maxStderrBytes - b.buf.Len()
	if remaining > 0 {
		if len(p) > remaining {
			_, _ = b.buf.Write(p[:remaining])
		} else {
			_, _ = b.buf.Write(p)
		}
	}
	return len(p), nil
}

func (b *boundedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return strings.TrimSpace(b.buf.String())
}

// Client manages a single read-only stdio MCP child process.
type Client struct {
	mu      sync.Mutex
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	scanner *bufio.Scanner
	stderr  *boundedBuffer
	log     *debuglog.Logger
	nextID  int
	closed  bool
	done    chan error
}

func buildServerArgs(opts LaunchOptions) ([]string, error) {
	if opts.ServerScript == "" || !filepath.IsAbs(opts.ServerScript) {
		return nil, errors.New("server script must be an absolute path")
	}
	hasWorkspace := opts.Workspace != ""
	hasConfig := opts.Config != ""
	if hasWorkspace == hasConfig {
		return nil, errors.New("specify exactly one of workspace or config")
	}
	args := []string{opts.ServerScript}
	if hasWorkspace {
		if opts.Root != "" {
			return nil, errors.New("root cannot be combined with workspace")
		}
		if !filepath.IsAbs(opts.Workspace) {
			return nil, errors.New("workspace must be an absolute path")
		}
		args = append(args, "--workspace", opts.Workspace)
	} else {
		if !filepath.IsAbs(opts.Config) {
			return nil, errors.New("config must be an absolute path")
		}
		args = append(args, "--config", opts.Config)
		if opts.Root != "" {
			if !filepath.IsAbs(opts.Root) {
				return nil, errors.New("root must be an absolute path")
			}
			args = append(args, "--root", opts.Root)
		}
	}
	// Always launch read-only; never allow writes from the docs browser TUI.
	args = append(args, "--read-only")
	return args, nil
}

// Start spawns Lore's stdio MCP server read-only and completes the MCP handshake.
func Start(ctx context.Context, opts LaunchOptions) (*Client, error) {
	args, err := buildServerArgs(opts)
	if err != nil {
		return nil, err
	}
	nodeBin := opts.NodeBin
	if nodeBin == "" {
		nodeBin = "node"
	}
	cmd := exec.CommandContext(ctx, nodeBin, args...)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, fmt.Errorf("create mcp stdin pipe: %w", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return nil, fmt.Errorf("create mcp stdout pipe: %w", err)
	}
	stderr := &boundedBuffer{}
	cmd.Stderr = stderr
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start lore mcp server: %w", err)
	}
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 0, 64*1024), maxFrameBytes)
	done := make(chan error, 1)
	go func() {
		done <- cmd.Wait()
	}()
	client := &Client{
		cmd:     cmd,
		stdin:   stdin,
		scanner: scanner,
		stderr:  stderr,
		log:     opts.Logger,
		done:    done,
	}
	client.log.Debug("mcp process started", "mode", "read-only")
	if err := client.initialize(); err != nil {
		client.log.Error("mcp initialize failed")
		_ = client.Close()
		return nil, err
	}
	client.log.Info("mcp session ready", "protocol", protocolVersion)
	return client, nil
}

func (c *Client) initialize() error {
	params := map[string]any{
		"protocolVersion": protocolVersion,
		"capabilities":    map[string]any{},
		"clientInfo": map[string]string{
			"name":    "lore-tui",
			"version": "0.0.0",
		},
	}
	if _, err := c.call("initialize", params); err != nil {
		if msg := c.stderr.String(); msg != "" {
			return fmt.Errorf("mcp initialize failed: %s", msg)
		}
		return fmt.Errorf("mcp initialize failed: %w", err)
	}
	return c.notify("notifications/initialized")
}

func (c *Client) writeFrame(req rpcRequest) error {
	payload, err := json.Marshal(req)
	if err != nil {
		return err
	}
	payload = append(payload, '\n')
	_, err = c.stdin.Write(payload)
	return err
}

func (c *Client) notify(method string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return errors.New("mcp client is closed")
	}
	return c.writeFrame(rpcRequest{JSONRPC: "2.0", Method: method})
}

func (c *Client) call(method string, params any) (json.RawMessage, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return nil, errors.New("mcp client is closed")
	}
	c.nextID++
	id := c.nextID
	if err := c.writeFrame(rpcRequest{
		JSONRPC: "2.0",
		ID:      &id,
		Method:  method,
		Params:  params,
	}); err != nil {
		return nil, err
	}
	for c.scanner.Scan() {
		line := strings.TrimSpace(c.scanner.Text())
		if line == "" {
			continue
		}
		var resp rpcResponse
		if err := json.Unmarshal([]byte(line), &resp); err != nil {
			return nil, fmt.Errorf("decode mcp response: %w", err)
		}
		if resp.ID == nil || *resp.ID != id {
			continue
		}
		if resp.Error != nil {
			return nil, fmt.Errorf("mcp error (%d): %s", resp.Error.Code, resp.Error.Message)
		}
		return resp.Result, nil
	}
	if err := c.scanner.Err(); err != nil {
		return nil, fmt.Errorf("read mcp response: %w", err)
	}
	if msg := c.stderr.String(); msg != "" {
		return nil, fmt.Errorf("mcp server exited: %s", msg)
	}
	return nil, errors.New("mcp server closed stdout unexpectedly")
}

func (c *Client) callTool(name string, args map[string]any, out any) error {
	start := time.Now()
	if args == nil {
		args = map[string]any{}
	}
	raw, err := c.call("tools/call", map[string]any{
		"name":      name,
		"arguments": args,
	})
	if err != nil {
		c.log.Error("mcp tool failed", "tool", name, "ms", time.Since(start).Milliseconds())
		return err
	}
	var result toolCallResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return fmt.Errorf("decode tool result: %w", err)
	}
	if len(result.Content) == 0 {
		return fmt.Errorf("tool %s returned empty content", name)
	}
	text := result.Content[0].Text
	if result.IsError {
		c.log.Error("mcp tool denied", "tool", name, "ms", time.Since(start).Milliseconds())
		return errors.New(text)
	}
	if err := json.Unmarshal([]byte(text), out); err != nil {
		return fmt.Errorf("decode %s payload: %w", name, err)
	}
	c.log.Debug("mcp tool ok", "tool", name, "ms", time.Since(start).Milliseconds())
	return nil
}

// Describe calls describe_docs.
func (c *Client) Describe() (DescribeResult, error) {
	var out DescribeResult
	err := c.callTool("describe_docs", nil, &out)
	return out, err
}

// List calls list_docs with optional category, status and limit filters.
func (c *Client) List(category, status string, limit int) (ListResult, error) {
	args := map[string]any{}
	if category != "" {
		args["category"] = category
	}
	if status != "" {
		args["status"] = status
	}
	if limit > 0 {
		args["limit"] = limit
	}
	var out ListResult
	err := c.callTool("list_docs", args, &out)
	return out, err
}

// Search calls search_docs with a trimmed literal query and optional filters.
func (c *Client) Search(query, category, status string, limit int) (SearchResult, error) {
	args := map[string]any{"query": query}
	if category != "" {
		args["category"] = category
	}
	if status != "" {
		args["status"] = status
	}
	if limit > 0 {
		args["limit"] = limit
	}
	var out SearchResult
	err := c.callTool("search_docs", args, &out)
	return out, err
}

// Read calls read_doc for a relative document path.
func (c *Client) Read(path string) (ReadResult, error) {
	var out ReadResult
	err := c.callTool("read_doc", map[string]any{"path": path}, &out)
	return out, err
}

// NextAdr calls next_adr_number.
func (c *Client) NextAdr() (NextAdrResult, error) {
	var out NextAdrResult
	err := c.callTool("next_adr_number", nil, &out)
	return out, err
}

// ListPrompts calls prompts/list for the bound read-only session.
func (c *Client) ListPrompts() (PromptListResult, error) {
	start := time.Now()
	raw, err := c.call("prompts/list", map[string]any{})
	if err != nil {
		c.log.Error("mcp prompts/list failed", "ms", time.Since(start).Milliseconds())
		return PromptListResult{}, err
	}
	var out PromptListResult
	if err := json.Unmarshal(raw, &out); err != nil {
		return PromptListResult{}, fmt.Errorf("decode prompts/list payload: %w", err)
	}
	c.log.Debug("mcp prompts/list ok", "count", len(out.Prompts), "ms", time.Since(start).Milliseconds())
	return out, nil
}

// GetPrompt calls prompts/get for one read-only enablement skill and optional focus string.
func (c *Client) GetPrompt(name, focus string) (PromptGetResult, error) {
	start := time.Now()
	params := map[string]any{"name": name}
	if trimmed := strings.TrimSpace(focus); trimmed != "" {
		params["arguments"] = map[string]string{"focus": trimmed}
	}
	raw, err := c.call("prompts/get", params)
	if err != nil {
		c.log.Error("mcp prompts/get failed", "prompt", name, "ms", time.Since(start).Milliseconds())
		return PromptGetResult{}, err
	}
	var out PromptGetResult
	if err := json.Unmarshal(raw, &out); err != nil {
		return PromptGetResult{}, fmt.Errorf("decode prompts/get payload: %w", err)
	}
	c.log.Debug("mcp prompts/get ok", "prompt", name, "ms", time.Since(start).Milliseconds())
	return out, nil
}

// Close closes stdin so Lore's server exits cleanly, falling back to SIGTERM/Kill.
func (c *Client) Close() error {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return nil
	}
	c.closed = true
	c.log.Debug("mcp closing")
	_ = c.stdin.Close()
	c.mu.Unlock()

	select {
	case <-c.done:
		return nil
	case <-time.After(shutdownWait):
		if c.cmd.Process != nil {
			_ = c.cmd.Process.Signal(syscall.SIGTERM)
		}
	}
	select {
	case <-c.done:
		return nil
	case <-time.After(shutdownWait):
		if c.cmd.Process != nil {
			_ = c.cmd.Process.Kill()
		}
		<-c.done
		return nil
	}
}
