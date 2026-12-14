import { lstatSync, mkdirSync, realpathSync, type BigIntStats } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, parse, sep } from 'node:path';
import { hasCode, RegistryError } from './errors.ts';
import { absolutePath, storedPath } from './paths.ts';

const PRIVATE_DIRECTORY = 0o700;
export const PRIVATE_FILE = 0o600;

/** Resolve developer storage for CLI or workspace startup. Never fall back to the working tree. */
export function registryDirectory(base = process.env.XDG_CONFIG_HOME, home = homedir()) {
	const root = base || home;
	if (
		!absolutePath(root) ||
		root.split(sep).some((part) => part === '..' || part === '.' || part === '.git')
	) {
		throw new RegistryError('location');
	}
	return base ? join(root, 'lore') : join(root, '.config', 'lore');
}

export function inspect(path: string) {
	return lstatSync(path, { bigint: true, throwIfNoEntry: false });
}

export function owned(stats: BigIntStats) {
	return process.geteuid !== undefined && stats.uid === BigInt(process.geteuid());
}

export function sameFile(a: BigIntStats, b: BigIntStats | undefined) {
	return b !== undefined && a.dev === b.dev && a.ino === b.ino;
}

function createDirectory(path: string) {
	try {
		mkdirSync(path, { mode: PRIVATE_DIRECTORY });
	} catch (error) {
		if (!hasCode(error, 'EEXIST')) throw error;
	}
	return inspect(path);
}

function checkComponent(path: string, create: boolean) {
	const stats = inspect(path) ?? (create ? createDirectory(path) : undefined);
	if (!stats) throw new RegistryError('missing');
	if (!stats.isDirectory()) throw new RegistryError('unsafe');
	if (inspect(join(path, '.git'))) throw new RegistryError('location');
	return stats;
}

/** Check each component before descending or creating. Never chmod an existing directory. */
export function openDirectory(directory: string, create = false) {
	if (!storedPath(directory) || dirname(directory) === directory)
		throw new RegistryError('location');
	let path = parse(directory).root;
	for (const part of directory.slice(path.length).split(sep)) {
		path = join(path, part);
		const stats = checkComponent(path, create);
		if (path === dirname(directory) && (!owned(stats) || (stats.mode & 0o022n) !== 0n)) {
			throw new RegistryError('unsafe');
		}
	}
	const stats = inspect(directory);
	if (
		!stats?.isDirectory() ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_DIRECTORY) ||
		realpathSync.native(directory) !== directory
	)
		throw new RegistryError('unsafe');
	return { directory, file: join(directory, 'projects.json'), stats };
}

export type Location = ReturnType<typeof openDirectory>;

export function checkLocation(location: Location) {
	if (!sameFile(location.stats, openDirectory(location.directory).stats))
		throw new RegistryError('conflict');
}
