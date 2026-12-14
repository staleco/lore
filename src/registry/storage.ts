import { closeSync, constants, fstatSync, openSync, readSync, type BigIntStats } from 'node:fs';
import { sameVersion } from '../filesystem/confinement.ts';
import { registryFailure, RegistryError } from './errors.ts';
import {
	checkLocation,
	inspect,
	openDirectory,
	owned,
	PRIVATE_FILE,
	type Location,
} from './location.ts';
import { withWriter } from './lock.ts';
import { publish } from './publication.ts';
import { MAX_REGISTRY_BYTES, SCHEMA_VERSION, type Registry } from './types.ts';
import { decodeRegistry, encodeRegistry } from './validation.ts';

const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function checkFile(stats: BigIntStats) {
	if (
		!stats.isFile() ||
		stats.nlink !== 1n ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_FILE)
	)
		throw new RegistryError('unsafe');
	if (stats.size > MAX_REGISTRY_BYTES) throw new RegistryError('oversized');
}

function snapshot(location: Location, stats: BigIntStats) {
	checkFile(stats);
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
		return decodeRegistry(bytes, location.directory);
	} finally {
		closeSync(fd);
	}
}

/** Read without creating storage or requiring any registered checkout to be available. */
export function readRegistry(directory: string) {
	try {
		const location = openDirectory(directory);
		const stats = inspect(location.file);
		if (!stats) throw new RegistryError('missing');
		return snapshot(location, stats);
	} catch (error) {
		throw registryFailure(error);
	}
}

/** Only init may create a missing registry. A valid existing file is never rewritten by init. */
export function initializeRegistry(directory: string) {
	try {
		const location = openDirectory(directory, true);
		return withWriter(location, (check) => {
			const stats = inspect(location.file);
			if (stats) {
				snapshot(location, stats);
				return false;
			}
			const initial: Registry = {
				schemaVersion: SCHEMA_VERSION,
				discovery: 'explicit',
				projects: [],
				repositories: [],
			};
			publish(location, encodeRegistry(initial, directory), undefined, check);
			return true;
		});
	} catch (error) {
		throw registryFailure(error);
	}
}

/** Returning the original immutable snapshot means a no-op, preserving file identity and bytes. */
export function updateRegistry(directory: string, change: (value: Registry) => Registry) {
	try {
		const location = openDirectory(directory);
		return withWriter(location, (check) => {
			const stats = inspect(location.file);
			if (!stats) throw new RegistryError('missing');
			const previous = snapshot(location, stats);
			const next = change(previous);
			if (next === previous) return false;
			const bytes = encodeRegistry(next, directory);
			publish(location, bytes, stats, check);
			return true;
		});
	} catch (error) {
		throw registryFailure(error);
	}
}
