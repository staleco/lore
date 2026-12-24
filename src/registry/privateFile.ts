import { closeSync, constants, fstatSync, openSync, readSync, type BigIntStats } from 'node:fs';
import { sameVersion } from '../filesystem/confinement.ts';
import { RegistryError } from './errors.ts';
import { checkLocation, inspect, owned, PRIVATE_FILE, type Location } from './location.ts';

const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function checkFile(stats: BigIntStats) {
	if (
		!stats.isFile() ||
		stats.nlink !== 1n ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_FILE)
	)
		throw new RegistryError('unsafe');
}

/** Read a bounded, private file only while its identity and directory remain stable. */
export function readPrivateFile(location: Location, stats: BigIntStats, maxBytes: number) {
	checkFile(stats);
	if (stats.size > maxBytes) throw new RegistryError('oversized');
	const fd = openSync(location.file, READ_FLAGS);
	try {
		if (!sameVersion(stats, fstatSync(fd, { bigint: true }))) throw new RegistryError('conflict');
		const bytes = Buffer.alloc(Number(stats.size));
		let offset = 0;
		while (offset < bytes.length) {
			const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
			if (!count) throw new RegistryError('conflict');
			offset += count;
		}
		checkLocation(location);
		const current = inspect(location.file);
		if (!current || !sameVersion(stats, current)) throw new RegistryError('conflict');
		return bytes;
	} finally {
		closeSync(fd);
	}
}
