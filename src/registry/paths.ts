import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { hasCode, RegistryError } from './errors.ts';

/** Stored paths must be safe for explicit display and independent of the launch directory. */
export function absolutePath(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		isAbsolute(value) &&
		value.isWellFormed() &&
		!/\p{Cc}|\p{Cf}|\p{Zl}|\p{Zp}/u.test(value)
	);
}

export function storedPath(value: unknown): value is string {
	return absolutePath(value) && resolve(value) === value;
}

export function contains(parent: string, child: string) {
	const path = relative(parent, child);
	return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

/** Keep registry storage disjoint from both the served tree and checkout mappings. */
export function separate(directory: string, path: string) {
	if (contains(directory, path) || contains(path, directory)) throw new RegistryError('location');
}

/** Resolve explicit directory aliases. Missing paths are only eligible for exact stale unlink. */
export function repositoryPath(path: string, allowMissing = false) {
	if (!absolutePath(path)) throw new RegistryError('repository');
	try {
		const canonical = realpathSync.native(path);
		if (!storedPath(canonical) || !statSync(canonical).isDirectory())
			throw new RegistryError('repository');
		return canonical;
	} catch (error) {
		if (allowMissing && hasCode(error, 'ENOENT') && storedPath(path)) return path;
		throw new RegistryError('repository');
	}
}
