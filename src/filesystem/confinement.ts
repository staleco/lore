import { lstatSync, mkdirSync, readdirSync, realpathSync, type BigIntStats } from 'node:fs';
import { join } from 'node:path';
import type { ProjectSession } from '../projects/projectSession.ts';
import { documentSegments, isExcluded, isMarkdown, isVisibleName } from './paths.ts';

/** Prevent raw operating-system errors from disclosing absolute paths to callers. */
export function confined<T>(operation: () => T): T {
	try {
		return operation();
	} catch (error) {
		if (error instanceof Error && 'code' in error) {
			throw new Error('Document filesystem operation failed.', { cause: error });
		}
		throw error;
	}
}

/** Require an explicit writable binding even when a caller bypasses the engine. */
export function requireWritable(session: ProjectSession): void {
	if (session.readOnly !== false) throw new Error('Session is read-only.');
}

function inspect(path: string) {
	return lstatSync(path, { bigint: true, throwIfNoEntry: false });
}

function validateDirectory(path: string, stats: BigIntStats | undefined) {
	if (!stats?.isDirectory() || realpathSync.native(path) !== path) {
		throw new Error('Unsafe or missing document directory.');
	}
}

function verifyRoot(session: ProjectSession) {
	const stats = inspect(session.docsRoot);
	validateDirectory(session.docsRoot, stats);
	if (stats?.dev !== session.rootDevice || stats.ino !== session.rootInode) {
		throw new Error('Documentation root changed. Rebind the project.');
	}
}

function ensureParent(path: string, create: boolean) {
	let stats = inspect(path);
	if (!stats && create) {
		mkdirSync(path);
		stats = inspect(path);
	}
	validateDirectory(path, stats);
}

/** Return a checked candidate and snapshot. Missing final entries are allowed for creation. */
export function locate(session: ProjectSession, path: string, createParents = false) {
	if (createParents) requireWritable(session);
	const segments = documentSegments(path, session.policy);
	const name = segments.pop();
	if (!name) throw new Error('Missing document name.');
	verifyRoot(session);
	let parent = session.docsRoot;
	for (const segment of segments) {
		parent = join(parent, segment);
		ensureParent(parent, createParents);
	}
	const file = join(parent, name);
	const stats = inspect(file);
	if (stats && (!stats.isFile() || stats.nlink !== 1n || realpathSync.native(file) !== file)) {
		throw new Error('Unsafe document target.');
	}
	return { file, stats };
}

/** Compare a validated path snapshot with an opened file or pending replacement. */
export function sameVersion(a: BigIntStats, b: BigIntStats): boolean {
	return (
		a.dev === b.dev &&
		a.ino === b.ino &&
		a.ctimeNs === b.ctimeNs &&
		a.mtimeNs === b.mtimeNs &&
		a.size === b.size &&
		b.nlink === 1n
	);
}

function entries(directory: string) {
	validateDirectory(directory, inspect(directory));
	return readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
		a.name.localeCompare(b.name, 'en'),
	);
}

function* walk(session: ProjectSession, prefix: string): Generator<string> {
	const directory = join(session.docsRoot, prefix);
	for (const entry of confined(() => entries(directory))) {
		const path = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (!isVisibleName(entry.name) || isExcluded(path, session.policy)) continue;
		if (entry.isDirectory()) {
			yield* walk(session, path);
		} else if (entry.isFile() && isMarkdown(path, session.policy)) {
			const stats = confined(() => inspect(join(directory, entry.name)));
			if (stats?.isFile() && stats.nlink === 1n) yield path;
		}
	}
}

/** Enumerate visible relative paths in stable order, without accumulating an entire tree. */
export function* documentPaths(session: ProjectSession): Generator<string> {
	confined(() => verifyRoot(session));
	yield* walk(session, '');
}
