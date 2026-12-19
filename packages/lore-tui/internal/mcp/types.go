package mcp

// Frontmatter mirrors Lore's parsed Markdown frontmatter fields.
type Frontmatter struct {
	Number         string            `json:"number,omitempty"`
	Title          string            `json:"title,omitempty"`
	Description    string            `json:"description,omitempty"`
	Author         string            `json:"author,omitempty"`
	Date           string            `json:"date,omitempty"`
	Status         string            `json:"status,omitempty"`
	Classification string            `json:"classification,omitempty"`
	Permissions    []string          `json:"permissions,omitempty"`
	Navigation     map[string]string `json:"navigation,omitempty"`
}

// DocSummary represents a single document returned by list_docs or search_docs.
type DocSummary struct {
	Path        string      `json:"path"`
	Category    string      `json:"category"`
	Frontmatter Frontmatter `json:"frontmatter"`
}

// SearchMatch is one matching line inside a search_docs result.
type SearchMatch struct {
	LineNumber int    `json:"lineNumber"`
	Line       string `json:"line"`
}

// SearchHit pairs document metadata with line matches.
type SearchHit struct {
	Path        string        `json:"path"`
	Category    string        `json:"category"`
	Frontmatter Frontmatter   `json:"frontmatter"`
	Matches     []SearchMatch `json:"matches"`
}

// CategoryInfo describes one documentation category and its count.
type CategoryInfo struct {
	Name        string `json:"name"`
	DocCount    int    `json:"docCount"`
	Description string `json:"description"`
}

// NextAdrResult mirrors Lore's next_adr_number payload.
type NextAdrResult struct {
	HighestNumber       *string `json:"highestNumber"`
	NextNumber          string  `json:"nextNumber"`
	BucketDirectory     *string `json:"bucketDirectory"`
	SuggestedPathPrefix string  `json:"suggestedPathPrefix"`
}

// AdrInfo describes ADR configuration and preview inside describe_docs.
type AdrInfo struct {
	Directory  string        `json:"directory"`
	Digits     int           `json:"digits"`
	BucketSize *int          `json:"bucketSize"`
	Next       NextAdrResult `json:"next"`
}

// DescribeResult mirrors Lore's describe_docs payload.
type DescribeResult struct {
	ServerName    string         `json:"serverName"`
	ServerVersion string         `json:"serverVersion"`
	ReadOnly      bool           `json:"readOnly"`
	TotalDocs     int            `json:"totalDocs"`
	Categories    []CategoryInfo `json:"categories"`
	Adr           AdrInfo        `json:"adr"`
}

// ListResult mirrors Lore's list_docs payload.
type ListResult struct {
	TotalMatched int          `json:"totalMatched"`
	Returned     int          `json:"returned"`
	Docs         []DocSummary `json:"docs"`
}

// SearchResult mirrors Lore's search_docs payload.
type SearchResult struct {
	Query             string      `json:"query"`
	TotalMatchedFiles int         `json:"totalMatchedFiles"`
	Results           []SearchHit `json:"results"`
}

// ReadResult mirrors Lore's read_doc payload.
type ReadResult struct {
	Path        string      `json:"path"`
	Category    string      `json:"category"`
	Frontmatter Frontmatter `json:"frontmatter"`
	TotalLines  int         `json:"totalLines"`
	StartLine   int         `json:"startLine"`
	EndLine     int         `json:"endLine"`
	Content     string      `json:"content"`
}

// PromptArgument describes an optional or required argument accepted by an MCP prompt.
type PromptArgument struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Required    bool   `json:"required"`
}

// PromptInfo describes one read-only prompt returned by prompts/list.
type PromptInfo struct {
	Name        string           `json:"name"`
	Description string           `json:"description"`
	Arguments   []PromptArgument `json:"arguments"`
}

// PromptListResult mirrors Lore's prompts/list payload.
type PromptListResult struct {
	Prompts []PromptInfo `json:"prompts"`
}

// PromptMessageContent holds text content inside an MCP prompt message.
type PromptMessageContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

// PromptMessage represents one message returned by prompts/get.
type PromptMessage struct {
	Role    string               `json:"role"`
	Content PromptMessageContent `json:"content"`
}

// PromptGetResult mirrors Lore's prompts/get payload.
type PromptGetResult struct {
	Description string          `json:"description"`
	Messages    []PromptMessage `json:"messages"`
}

// Service defines the read-only operations exposed by Lore's MCP server to the TUI.
type Service interface {
	Describe() (DescribeResult, error)
	List(category, status string, limit int) (ListResult, error)
	Search(query, category, status string, limit int) (SearchResult, error)
	Read(path string) (ReadResult, error)
	NextAdr() (NextAdrResult, error)
	ListPrompts() (PromptListResult, error)
	GetPrompt(name, focus string) (PromptGetResult, error)
	Close() error
}
