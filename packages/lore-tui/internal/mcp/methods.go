package mcp

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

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
