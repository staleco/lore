import { closeSync, fstatSync, openSync, unlinkSync, type BigIntStats } from 'node:fs';
import { join } from 'node:path';
import { hasCode, RegistryError } from './errors.ts';
import { checkLocation, inspect, PRIVATE_FILE, sameFile, type Location } from './location.ts';

/** Keep the descriptor open until cleanup so a replacement cannot reuse its inode. */
export function withExclusiveFile<T>(
	path: string,
	exists: 'locked' | 'conflict',
	run: (fd: number, original: BigIntStats) => T,
): T {
	let fd: number;
	try {
		fd = openSync(path, 'wx', PRIVATE_FILE);
	} catch (error) {
		if (hasCode(error, 'EEXIST')) throw new RegistryError(exists);
		throw error;
	}
	try {
		const original = fstatSync(fd, { bigint: true });
		try {
			return run(fd, original);
		} finally {
			if (sameFile(original, inspect(path))) unlinkSync(path);
		}
	} finally {
		closeSync(fd);
	}
}

/** Serialize the complete read-modify-publish cycle. Never guess that a lock is stale. */
export function withWriter<T>(location: Location, run: (check: () => void) => T): T {
	const lock = join(location.directory, 'projects.lock');
	return withExclusiveFile(lock, 'locked', (_fd, original) => {
		function check() {
			checkLocation(location);
			const current = inspect(lock);
			if (!sameFile(original, current) || current?.nlink !== 1n)
				throw new RegistryError('conflict');
		}
		check();
		return run(check);
	});
}
