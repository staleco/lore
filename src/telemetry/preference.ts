import type { BigIntStats } from 'node:fs';
import { join } from 'node:path';
import { RegistryError } from '../registry/errors.ts';
import { inspect, openDirectory, registryDirectory, type Location } from '../registry/location.ts';
import { withWriter } from '../registry/lock.ts';
import { readPrivateFile } from '../registry/privateFile.ts';
import { publish } from '../registry/publication.ts';

export type Preference = 'enabled' | 'disabled';
const MAX_BYTES = Buffer.byteLength('disabled\n');

function storage(env: NodeJS.ProcessEnv, create: boolean) {
	const directory = registryDirectory(env.XDG_CONFIG_HOME ?? '', env.HOME);
	return { ...openDirectory(directory, create), file: join(directory, 'telemetry') };
}

function decode(location: Location, stats: BigIntStats): Preference {
	const value = readPrivateFile(location, stats, MAX_BYTES).toString('utf8');
	if (value === 'enabled\n') return 'enabled';
	if (value === 'disabled\n') return 'disabled';
	throw new RegistryError('invalid');
}

/** Only genuinely absent storage means the default. Never consult project mappings. */
export function readPreference(env: NodeJS.ProcessEnv) {
	let location: Location;
	try {
		location = storage(env, false);
	} catch (error) {
		if (error instanceof RegistryError && error.problem === 'missing') return 'default';
		throw error;
	}
	const stats = inspect(location.file);
	return stats ? decode(location, stats) : 'default';
}

/** Allow opting out before init, without creating or changing projects.json. */
export function savePreference(env: NodeJS.ProcessEnv, value: Preference) {
	const location = storage(env, true);
	withWriter(location, (check) => {
		const stats = inspect(location.file);
		if (stats && decode(location, stats) === value) return;
		publish(location, Buffer.from(`${value}\n`), stats, check);
	});
}
