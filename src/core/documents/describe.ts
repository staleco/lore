import { documentPaths } from '../../filesystem/confinement.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';
import { highestDecision, nextDecision } from '../decisions/numbering.ts';
import { categoryOf, ROOT_CATEGORY } from './discovery.ts';

function categoryOrder(a: string, b: string) {
	if (a === b) return 0;
	if (a === ROOT_CATEGORY) return 1;
	if (b === ROOT_CATEGORY) return -1;
	return a.localeCompare(b, 'en');
}

function inventory(session: ProjectSession) {
	const { adr, categoryDescriptions } = session.policy;
	const counts = new Map<string, number>();
	let totalDocs = 0;
	let highest: number | undefined;
	for (const path of documentPaths(session)) {
		const category = categoryOf(path);
		counts.set(category, (counts.get(category) ?? 0) + 1);
		totalDocs++;
		highest = highestDecision(highest, path, adr);
	}
	const categories = [...counts.keys()].sort(categoryOrder).map((name) => ({
		name,
		docCount: counts.get(name) ?? 0,
		description: Object.hasOwn(categoryDescriptions, name) ? categoryDescriptions[name] : null,
	}));
	return { categories, totalDocs, highest };
}

/** Discover category counts even if the project has exhausted its decision sequence. */
export function discoverCategories(session: ProjectSession) {
	return inventory(session).categories;
}

/** Describe current policy, categories and decision sequence in a single metadata-only walk. */
export function describeDocuments(session: ProjectSession) {
	const { adr, allowedExtensions, excludedPaths, limits, conventions } = session.policy;
	const { categories, totalDocs, highest } = inventory(session);
	return {
		readOnly: session.readOnly,
		allowedExtensions,
		excludedPaths,
		limits,
		adr: {
			directory: adr.directory,
			digits: adr.digits,
			bucketSize: adr.bucketSize,
			next: nextDecision(highest, adr),
		},
		totalDocs,
		categories,
		conventions,
	};
}
