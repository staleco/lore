import type { ProjectSession } from '../../projects/projectSession.ts';
import { boundedLimit, discoverDocuments } from './discovery.ts';
import type { DocumentSummary, Filters } from './types.ts';

/** Count all matching documents while retaining only the requested page of metadata. */
export function listDocuments(session: ProjectSession, filters: Filters = {}) {
	const { defaultListLimit, maxListLimit } = session.policy.limits;
	const limit = boundedLimit(filters.limit, defaultListLimit, maxListLimit);
	const docs: DocumentSummary[] = [];
	let totalMatched = 0;
	for (const { summary } of discoverDocuments(session, filters)) {
		totalMatched++;
		if (docs.length < limit) docs.push(summary);
	}
	return { totalMatched, returned: docs.length, docs };
}
