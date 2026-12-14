import { documentPaths } from '../../filesystem/confinement.ts';
import { readDocument } from '../../filesystem/readFile.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';
import { parseFrontmatter } from '../frontmatter/parseFrontmatter.ts';
import type { Filters } from './types.ts';

export const ROOT_CATEGORY = 'root';

/** Classify a visible document by its first directory or the synthetic root category. */
export function categoryOf(path: string): string {
	const separator = path.indexOf('/');
	return separator === -1 ? ROOT_CATEGORY : path.slice(0, separator);
}

/** Enforce positive integer budgets and clamp client requests to policy maxima. */
export function boundedLimit(value: number | undefined, fallback: number, maximum: number): number {
	if (value === undefined) return fallback;
	if (!Number.isSafeInteger(value) || value < 1)
		throw new Error('Expected a positive integer limit.');
	return Math.min(maximum, value);
}

/** Filter before reading when possible and hold only the current document body. */
export function* discoverDocuments(session: ProjectSession, filters: Filters) {
	const categoryFilter = filters.category?.trim().toLowerCase();
	const status = filters.status?.trim().toLowerCase();
	if (filters.category !== undefined && !categoryFilter) throw new Error('Expected a category.');
	for (const path of documentPaths(session)) {
		const category = categoryOf(path);
		if (categoryFilter && category.toLowerCase() !== categoryFilter) continue;
		const { content } = readDocument(session, path);
		const frontmatter = parseFrontmatter(content);
		if (status && frontmatter.status?.toLowerCase() !== status) continue;
		yield { summary: { path, category, frontmatter }, content };
	}
}
