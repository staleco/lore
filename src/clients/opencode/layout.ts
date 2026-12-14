import { realpathSync, type BigIntStats } from 'node:fs';
import { dirname, join } from 'node:path';
import { inspect, openDirectory, owned, sameFile } from '../../registry/location.ts';
import { separate } from '../../registry/paths.ts';
import { readRegistry } from '../../registry/storage.ts';
import { PLUGIN_FILE, pluginBytes } from './artifact.ts';

export class AdapterError extends Error {}

export function conflict(): never {
	throw new AdapterError('Adapter files changed or conflict. Inspect them before retrying.');
}

/** Inspect only known directories; never create or change OpenCode's configuration root. */
export function clientDirectory(path: string) {
	const stats = inspect(path);
	if (!stats) return;
	if (
		!stats.isDirectory() ||
		!owned(stats) ||
		(stats.mode & 0o022n) !== 0n ||
		realpathSync.native(path) !== path ||
		inspect(join(path, '.git'))
	)
		throw new AdapterError('Check OpenCode directory ownership, permissions and links.');
	return stats;
}

export function adapterLayout(directory: string) {
	const location = openDirectory(directory);
	const config = dirname(directory);
	const client = join(config, 'opencode');
	const root = clientDirectory(client);
	if (!root) throw new AdapterError('Expected an existing OpenCode configuration directory.');
	const plugins = join(client, 'plugins');
	return {
		location,
		client,
		root,
		plugins,
		file: join(plugins, PLUGIN_FILE),
		receipt: join(directory, 'opencode-plugin.json'),
		bytes: pluginBytes(config),
	};
}

export type Layout = ReturnType<typeof adapterLayout>;

export function checkDirectories(layout: Layout, plugins?: BigIntStats) {
	if (!sameFile(layout.root, clientDirectory(layout.client))) conflict();
	const current = clientDirectory(layout.plugins);
	if (plugins && !sameFile(plugins, current)) conflict();
	return current;
}

/** Even an explicitly configured XDG directory may overlap a non-Git project. */
export function checkSeparation(layout: Layout) {
	const registry = readRegistry(layout.location.directory);
	for (const { path } of registry.repositories) separate(layout.plugins, path);
	for (const { policyPath, docsRoot } of registry.projects) {
		separate(layout.plugins, policyPath);
		separate(layout.plugins, docsRoot);
	}
}
