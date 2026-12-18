import type { ProjectSession } from '../../projects/projectSession.ts';
import { boundedLimit, discoverDocuments } from './discovery.ts';
import type { SearchMatch, SearchOptions, SearchResult } from './types.ts';

function* lines(content: string) {
	let start = 0;
	while (start < content.length) {
		const next = content.indexOf('\n', start);
		const end = next === -1 ? content.length : next;
		yield content.slice(start, end);
		start = end + 1;
	}
}

function matchingLines(content: string, needle: string, limit: number, width: number) {
	if (needle.includes('\n') || !content.toLowerCase().includes(needle)) return null;
	if (limit === 0) return [];
	const matches: SearchMatch[] = [];
	let lineNumber = 0;
	for (const line of lines(content)) {
		lineNumber++;
		if (!line.toLowerCase().includes(needle)) continue;
		const trimmed = line.trim();
		const snippet = trimmed.length > width ? `${trimmed.slice(0, width)}...` : trimmed;
		matches.push({ lineNumber, line: snippet });
		if (matches.length === limit) break;
	}
	return matches.length ? matches : null;
}

/** Search paths and complete lines, including frontmatter, with bounded retained snippets. */
export function searchDocuments(session: ProjectSession, options: SearchOptions) {
	const query = options.query.trim();
	if (!query) throw new Error('Search query must be non-empty.');
	const needle = query.toLowerCase();
	const limits = session.policy.limits;
	const limit = boundedLimit(options.limit, limits.defaultSearchLimit, limits.maxSearchLimit);
	const perFile = boundedLimit(
		options.maxMatchesPerFile,
		limits.defaultMatchesPerFile,
		limits.maxMatchesPerFile,
	);
	const results: SearchResult[] = [];
	let totalMatchedFiles = 0;
	for (const { summary, content } of discoverDocuments(session, options)) {
		const pathMatch = summary.path.toLowerCase().includes(needle);
		const retain = results.length < limit;
		if (pathMatch && !retain) {
			totalMatchedFiles++;
			continue;
		}
		const matches = matchingLines(
			content,
			needle,
			retain ? perFile : 0,
			limits.maxLineSnippetChars,
		);
		if (!pathMatch && !matches) continue;
		if (retain) results.push({ ...summary, matches: matches ?? [] });
		totalMatchedFiles++;
	}
	return { query, totalMatchedFiles, results };
}
