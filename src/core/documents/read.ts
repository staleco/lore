import { readDocument } from '../../filesystem/readFile.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';
import { lookupDecision } from '../decisions/lookup.ts';
import { parseFrontmatter } from '../frontmatter/parseFrontmatter.ts';
import { categoryOf } from './discovery.ts';
import type { ReadOptions } from './types.ts';

function resolvePath(session: ProjectSession, options: ReadOptions) {
	if (options.path?.trim() && options.adrNumber === undefined) return options.path;
	if (options.adrNumber?.trim() && options.path === undefined) {
		return lookupDecision(session, options.adrNumber);
	}
	throw new Error('Provide exactly one of path or adrNumber.');
}

/** Slice normalized lines without losing metadata from the complete document. */
export function readBySelector(session: ProjectSession, options: ReadOptions) {
	const path = resolvePath(session, options);
	const { content } = readDocument(session, path);
	const lines = content.split(/\r?\n/);
	const totalLines = lines.length;
	const startLine = options.startLine ?? 1;
	const requestedEnd = options.endLine ?? totalLines;
	const endLine = Math.min(totalLines, requestedEnd);
	if (
		!Number.isSafeInteger(startLine) ||
		!Number.isSafeInteger(requestedEnd) ||
		startLine < 1 ||
		startLine > endLine
	) {
		throw new Error('Invalid line range.');
	}
	return {
		path,
		category: categoryOf(path),
		frontmatter: parseFrontmatter(content),
		totalLines,
		startLine,
		endLine,
		content: lines.slice(startLine - 1, endLine).join('\n'),
	};
}
