import { lstatSync } from 'node:fs';
import { dirname, join, parse, resolve, sep } from 'node:path';
import { RegistryError } from '../registry/errors.ts';
import { absolutePath, repositoryPath } from '../registry/paths.ts';
import type { Repository } from '../registry/types.ts';

export const MAX_COMPONENTS = 128;

/** Reject traversal before normalization can discard a checkout or symlink boundary. */
export function validWorkspace(path: string) {
	return (
		absolutePath(path) &&
		!path.split(sep).some((part) => part === '..' || part.toLowerCase() === '.git')
	);
}

export function canonicalWorkspace(path: string) {
	if (!validWorkspace(path)) throw new RegistryError('workspace');
	const canonical = repositoryPath(path);
	if (!validWorkspace(canonical)) throw new RegistryError('workspace');
	return canonical;
}

/** A worktree file is a boundary. Never open it, follow a marker link or run Git. */
export function checkoutBoundary(directory: string) {
	try {
		const marker = lstatSync(join(directory, '.git'), { throwIfNoEntry: false });
		if (!marker) return false;
		if (marker.isDirectory() || marker.isFile()) return true;
	} catch {
		// An inaccessible marker cannot safely be treated as absent.
	}
	throw new RegistryError('workspace');
}

/** Never inspect a marker above the outermost possible link. */
function candidates(directory: string, mappings: ReadonlyMap<string, string>) {
	const paths: string[] = [];
	let count = 0;
	for (let path = directory; path !== dirname(path); path = dirname(path)) {
		if (paths.length === MAX_COMPONENTS) throw new RegistryError('workspace');
		paths.push(path);
		if (mappings.has(path)) count = paths.length;
	}
	return paths.slice(0, count);
}

function owner(paths: readonly string[], mappings: ReadonlyMap<string, string>) {
	let id: string | undefined;
	for (const path of paths) {
		const candidate = mappings.get(path);
		if (candidate && id && candidate !== id) throw new RegistryError('ambiguous');
		id ??= candidate;
		if (checkoutBoundary(path)) break;
	}
	if (!id) throw new RegistryError('unlinked');
	return id;
}

/** Expand one supplied component at a time so a parent alias cannot mask a redirected link. */
function* aliasSpellings(requested: string, canonical: string) {
	if (requested === canonical) return;
	yield requested;
	let parent = parse(requested).root;
	const parts = requested.slice(parent.length).split(sep);
	for (const [index, part] of parts.entries()) {
		const path = join(parent, part);
		parent = canonicalWorkspace(path);
		if (parent === path) continue;
		const spelling = join(parent, ...parts.slice(index + 1));
		if (spelling === canonical) return;
		yield spelling;
	}
	if (parent !== canonical) throw new RegistryError('redirected');
}

/** Match whole canonical ancestors only. A replaced registered path is not a fresh alias. */
export function selectWorkspace(workspace: string, repositories: readonly Repository[]) {
	const canonical = canonicalWorkspace(workspace);
	const requested = resolve(workspace);
	const mappings = new Map(repositories.map(({ path, projectId }) => [path, projectId]));
	const paths = candidates(canonical, mappings);
	const id = owner(paths, mappings);
	function checkAliases() {
		for (const spelling of aliasSpellings(requested, canonical)) {
			const aliases = candidates(spelling, mappings);
			if (!aliases.length) continue;
			if (aliases.some((path) => mappings.has(path) && !paths.includes(path)))
				throw new RegistryError('redirected');
			if (owner(aliases, mappings) !== id) throw new RegistryError('ambiguous');
		}
	}
	checkAliases();
	function recheck() {
		if (canonicalWorkspace(workspace) !== canonical || owner(paths, mappings) !== id)
			throw new RegistryError('redirected');
		checkAliases();
	}
	return { id, canonical, recheck };
}
