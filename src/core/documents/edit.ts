import { requireWritable } from '../../filesystem/confinement.ts';
import { readDocument } from '../../filesystem/readFile.ts';
import { writeDocument } from '../../filesystem/writeFile.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';

/** Exact text replacement; repeated targets require explicit consent. */
export interface EditOptions {
	readonly path: string;
	readonly target: string;
	readonly replacement: string;
	readonly replaceAll?: boolean;
}

function countMatches(content: string, target: string) {
	let count = 0;
	let index = content.indexOf(target);
	while (index !== -1) {
		count++;
		index = content.indexOf(target, index + target.length);
	}
	return count;
}

/** Apply a bounded literal edit against the version that was actually read. */
export function editDocument(session: ProjectSession, options: EditOptions) {
	requireWritable(session);
	const { path, target, replacement, replaceAll } = options;
	if (typeof target !== 'string' || !target || !target.isWellFormed())
		throw new Error('Expected a non-empty edit target.');
	if (typeof replacement !== 'string' || !replacement.isWellFormed())
		throw new Error('Expected replacement text.');
	const { content, stats } = readDocument(session, path);
	const replacements = countMatches(content, target);
	if (!replacements) throw new Error('Target text not found.');
	if (replacements > 1 && replaceAll !== true) {
		throw new Error(`Target matched ${replacements} times. Explicit replaceAll required.`);
	}
	// Bound expansion before allocating the result, particularly for repeated targets.
	const growth = Buffer.byteLength(replacement) - Buffer.byteLength(target);
	if (Buffer.byteLength(content) + growth * replacements > session.policy.limits.maxDocBytes) {
		throw new Error('Edited document exceeds byte limit.');
	}
	const updated = content.replaceAll(target, () => replacement);
	writeDocument(session, path, updated, { expected: stats });
	return { path, replacements };
}
