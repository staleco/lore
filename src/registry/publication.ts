import { randomUUID } from 'node:crypto';
import {
	fchmodSync,
	fstatSync,
	fsyncSync,
	linkSync,
	renameSync,
	writeFileSync,
	type BigIntStats,
} from 'node:fs';
import { join } from 'node:path';
import { sameVersion } from '../filesystem/confinement.ts';
import { hasCode, RegistryError } from './errors.ts';
import { inspect, PRIVATE_FILE, sameFile, type Location } from './location.ts';
import { withExclusiveFile } from './lock.ts';

function publishNew(temp: string, file: string) {
	try {
		// Exclusive publication: rename would overwrite a competing initializer.
		linkSync(temp, file);
	} catch (error) {
		if (hasCode(error, 'EEXIST')) throw new RegistryError('conflict');
		throw error;
	}
}

/** Publish one complete snapshot, refusing a changed lock, directory, target or staging file. */
export function publish(
	location: Location,
	payload: Buffer,
	previous: BigIntStats | undefined,
	checkWriter: () => void,
) {
	checkWriter();
	const temp = join(location.directory, `.projects-${randomUUID()}.tmp`);
	withExclusiveFile(temp, 'conflict', (fd, original) => {
		writeFileSync(fd, payload);
		fchmodSync(fd, PRIVATE_FILE);
		fsyncSync(fd);
		const staged = fstatSync(fd, { bigint: true });
		checkWriter();
		const current = inspect(temp);
		if (
			!sameFile(original, current) ||
			!current ||
			!sameVersion(staged, current) ||
			current.size !== BigInt(payload.length)
		)
			throw new RegistryError('conflict');
		if (!previous) return publishNew(temp, location.file);
		const target = inspect(location.file);
		if (!target || !sameVersion(previous, target)) throw new RegistryError('conflict');
		renameSync(temp, location.file);
	});
}
