import type { BigIntStats } from 'node:fs';
import { registryFailure, RegistryError } from './errors.ts';
import { inspect, openDirectory, type Location } from './location.ts';
import { withWriter } from './lock.ts';
import { readPrivateFile } from './privateFile.ts';
import { publish } from './publication.ts';
import { MAX_REGISTRY_BYTES, SCHEMA_VERSION, type Registry } from './types.ts';
import { decodeRegistry, encodeRegistry } from './validation.ts';

function snapshot(location: Location, stats: BigIntStats) {
	return decodeRegistry(readPrivateFile(location, stats, MAX_REGISTRY_BYTES), location.directory);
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
