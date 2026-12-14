import type { Frontmatter } from '../frontmatter/types.ts';

/** Caller-supplied filters for listing and searching visible documents. */
export interface Filters {
	readonly category?: string;
	readonly status?: string;
	readonly limit?: number;
}

/** Search uses a literal substring, not a regular expression. */
export interface SearchOptions extends Filters {
	readonly query: string;
	readonly maxMatchesPerFile?: number;
}

/** Read one document using a relative path or decision ID and optional inclusive range. */
export interface ReadOptions {
	readonly path?: string;
	readonly adrNumber?: string;
	readonly startLine?: number;
	readonly endLine?: number;
}

/** Result metadata never includes an absolute filesystem location. */
export interface DocumentSummary {
	readonly path: string;
	readonly category: string;
	readonly frontmatter: Frontmatter;
}

/** Line numbers are one-based, including the frontmatter block. */
export interface SearchMatch {
	readonly lineNumber: number;
	readonly line: string;
}

/** Search can match a path with no matching lines. */
export interface SearchResult extends DocumentSummary {
	readonly matches: readonly SearchMatch[];
}
