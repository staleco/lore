// Staged as checkout.mts. The only runtime imports from Lore are the two fixed file URLs below.
import assert from 'node:assert/strict';
import { closeSync, constants, lstatSync, openSync, realpathSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LaunchPaths } from '../../../src/clients/opencode/launch.ts';
import type { openCodePlugin } from '../../../src/clients/opencode/plugin.ts';
import type { openCodeContext } from '../../helpers/openCodeContext.ts';

export const CHECKOUT_STAGES = ['imports', 'metadata', 'protection', 'linked', 'inactive'] as const;
type Stage = (typeof CHECKOUT_STAGES)[number];
type Adapter = {
	plugin: ReturnType<typeof openCodePlugin>;
	location: typeof openCodeContext;
};

/** A permission error on an inactive location must not look like successful selection logic. */
export function checkMetadata(root: string) {
	for (const name of ['atlas/src/nested', 'unlinked', 'offline']) {
		const path = join(root, name);
		assert(realpathSync.native(path) === path && lstatSync(path).isDirectory());
	}
	assert(lstatSync(join(root, 'atlas/src/nested/.git')).isDirectory());
	for (const name of ['offline/.git', 'offline/missing.json']) {
		assert.equal(lstatSync(join(root, name), { throwIfNoEntry: false }), undefined);
	}
}

function denial(path: string, mode: number) {
	let fd: number;
	try {
		fd = openSync(path, mode | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	} catch (error) {
		assert(error instanceof Error && 'code' in error);
		assert(error.code === 'EPERM' || error.code === 'EACCES');
		return;
	}
	closeSync(fd);
	throw new Error('Unexpected access.');
}

/** All negative opens target disposable controls. Never attempt a write on the real checkout. */
export function checkProtection(home: string) {
	for (const name of ['../opencode.json', '.config/opencode/opencode.json']) {
		denial(join(home, name), constants.O_RDONLY);
	}
	for (const name of ['checkout.mts', '.config/lore/projects.json']) {
		denial(join(home, name), constants.O_WRONLY);
	}
	for (const project of ['atlas', 'meridian']) {
		denial(join(home, '..', project, 'settings/policy.json'), constants.O_WRONLY);
		denial(join(home, '..', project, 'docs/common.md'), constants.O_RDONLY);
	}
}

async function linked(adapter: Adapter, paths: LaunchPaths, directory: string) {
	const { context, servers } = adapter.location(directory);
	const dispose = await adapter.plugin.setup(context);
	assert(dispose && servers.size === 1);
	assert.deepEqual(servers.get('lore'), {
		type: 'local',
		command: [paths.node, paths.server, '--workspace', directory, '--read-only'],
		environment: { XDG_CONFIG_HOME: paths.config },
		protocol: 'legacy',
		pool: false,
	});
	await dispose();
	assert.equal(servers.size, 0);
}

export async function checkLocations(
	adapter: Adapter,
	paths: LaunchPaths,
	root: string,
	enter: (stage: Stage) => void,
) {
	enter('linked');
	const atlas = join(root, 'atlas/src');
	await linked(adapter, paths, atlas);
	await linked(adapter, paths, join(root, 'meridian/src'));
	enter('inactive');
	const denied = [
		{ directory: join(atlas, 'nested') },
		{ directory: join(root, 'unlinked') },
		{ directory: join(root, 'offline') },
		{ directory: atlas, workspaceID: 'remote' },
	];
	for (const location of denied) {
		const { context, servers } = adapter.location(location.directory);
		assert.equal(await adapter.plugin.setup({ ...context, location }), undefined);
		assert.equal(servers.size, 0);
	}
}

type Exports = { openCodePlugin: typeof openCodePlugin; openCodeContext: typeof openCodeContext };
function hasFunction<K extends keyof Exports>(module: unknown, key: K): module is Pick<Exports, K> {
	return (
		typeof module === 'object' && module !== null && typeof Reflect.get(module, key) === 'function'
	);
}

export async function runCheckout(home: string, checkout: string, enter: (stage: Stage) => void) {
	const root = dirname(home);
	const config = join(home, '.config');
	const paths = { node: process.execPath, server: join(checkout, 'src/mcp/server.ts'), config };
	const load = (name: string): Promise<unknown> => import(pathToFileURL(join(checkout, name)).href);
	const plugin = await load('src/clients/opencode/plugin.ts');
	const helper = await load('tests/helpers/openCodeContext.ts');
	assert(hasFunction(plugin, 'openCodePlugin') && hasFunction(helper, 'openCodeContext'));
	const adapter = { plugin: plugin.openCodePlugin(paths), location: helper.openCodeContext };
	enter('metadata');
	checkMetadata(root);
	enter('protection');
	checkProtection(home);
	await checkLocations(adapter, paths, root, enter);
}

if (import.meta.main) {
	let stage: Stage = 'imports';
	try {
		const home = import.meta.dirname;
		const checkout = process.argv[2];
		assert(process.argv.length === 3 && checkout && isAbsolute(checkout));
		assert(basename(dirname(home)).startsWith('lore-verification-'));
		assert(import.meta.filename === join(dirname(home), 'home/checkout.mts'));
		assert(process.cwd() === home && process.env.HOME === home);
		assert(process.env.XDG_CONFIG_HOME === join(home, '.config'));
		await runCheckout(home, checkout, (next) => {
			stage = next;
		});
		writeSync(1, 'pass\n');
	} catch {
		// A completed negative observation emits a fixed failure label, never a raw exception.
		writeSync(1, `!${stage}\n`);
	}
}
