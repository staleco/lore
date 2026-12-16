// Staged as checkout.mts. The only runtime imports from Lore are the two fixed file URLs below.
import assert from 'node:assert/strict';
import { closeSync, constants, lstatSync, openSync, realpathSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LaunchPaths } from '../../../src/clients/opencode/launch.ts';
import type { openCodePlugin } from '../../../src/clients/opencode/plugin.ts';
import type { openCodeContext } from '../../helpers/openCodeContext.ts';

export type CheckoutTrial = 'checkout' | 'checkout-cwd';
export const CHECKOUT_CWD = 'cwd';

export const CHECKOUT_STAGES = [
	'init',
	'adapter-import',
	'helper-import',
	'exports',
	'construct',
	'metadata',
	'protection',
	'linked',
	'inactive',
] as const;
export const CHECKOUT_ERRORS = [
	'EPERM',
	'EACCES',
	'ENOENT',
	'ENOTDIR',
	'ELOOP',
	'ERR_ACCESS_DENIED',
	'ERR_MODULE_NOT_FOUND',
	'ERR_INVALID_PACKAGE_CONFIG',
	'ERR_UNKNOWN_FILE_EXTENSION',
	'ERR_INVALID_TYPESCRIPT_SYNTAX',
	'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX',
	'ERR_ASSERTION',
	'syntax',
	'other',
] as const;
export const CHECKOUT_OPERATIONS = [
	'uv_cwd',
	'getcwd',
	'access',
	'lstat',
	'stat',
	'realpath',
	'readlink',
	'open',
	'read',
	'unknown',
] as const;
type Stage = (typeof CHECKOUT_STAGES)[number];
type Enter = (stage: Stage) => void;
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
	const { context, servers, tools } = adapter.location(directory);
	const dispose = await adapter.plugin.setup(context);
	assert(dispose && servers.size === 1 && tools());
	const name = servers.keys().next().value;
	assert(name && /^lore_[0-9a-f]{32}$/.test(name));
	const launch = servers.get(name);
	const expected = launch?.command.at(-1);
	assert(expected && /^v1\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(expected));
	assert.deepEqual(launch, {
		type: 'local',
		command: [
			paths.node,
			paths.server,
			'--workspace',
			directory,
			'--read-only',
			'--expect-binding',
			expected,
		],
		environment: { XDG_CONFIG_HOME: paths.config },
		protocol: 'legacy',
		pool: false,
		codemode: false,
	});
	await dispose();
	assert.equal(servers.size, 0);
	assert.equal(tools(), undefined);
	return name;
}

export async function checkLocations(
	adapter: Adapter,
	paths: LaunchPaths,
	root: string,
	enter: Enter,
) {
	enter('linked');
	const atlas = join(root, 'atlas/src');
	const first = await linked(adapter, paths, atlas);
	assert.notEqual(await linked(adapter, paths, join(root, 'meridian/src')), first);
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

function importModule(url: string): Promise<unknown> {
	return import(url);
}

export async function runCheckout(
	home: string,
	checkout: string,
	enter: Enter,
	load = importModule,
) {
	const root = dirname(home);
	const config = join(home, '.config');
	const paths = { node: process.execPath, server: join(checkout, 'src/mcp/server.ts'), config };
	enter('adapter-import');
	const plugin = await load(pathToFileURL(join(checkout, 'src/clients/opencode/plugin.ts')).href);
	enter('helper-import');
	const helper = await load(pathToFileURL(join(checkout, 'tests/helpers/openCodeContext.ts')).href);
	enter('exports');
	assert(hasFunction(plugin, 'openCodePlugin') && hasFunction(helper, 'openCodeContext'));
	enter('construct');
	const adapter = { plugin: plugin.openCodePlugin(paths), location: helper.openCodeContext };
	enter('metadata');
	checkMetadata(root);
	enter('protection');
	checkProtection(home);
	await checkLocations(adapter, paths, root, enter);
}

/** Inspect only data properties. Never format a thrown value or invoke diagnostic getters. */
function failure(stage: Stage, error: unknown) {
	try {
		if (error instanceof Error) {
			const code: unknown = Object.getOwnPropertyDescriptor(error, 'code')?.value;
			const syscall: unknown = Object.getOwnPropertyDescriptor(error, 'syscall')?.value;
			const fallback = error instanceof SyntaxError ? 'syntax' : 'other';
			const category = CHECKOUT_ERRORS.find((label) => label === code) ?? fallback;
			const operation = CHECKOUT_OPERATIONS.find((label) => label === syscall) ?? 'unknown';
			return `!${stage}:${category}:${operation}\n`;
		}
	} catch {
		// Even an uninspectable exception must leave only a fixed failure label.
	}
	return `!${stage}:other:unknown\n`;
}

/** Return exactly one bounded reply, including for failures before the first dynamic import. */
export async function checkoutReply(run: (enter: Enter) => Promise<void>) {
	let stage: Stage = 'init';
	try {
		await run((next) => {
			stage = next;
		});
		return 'pass\n';
	} catch (error) {
		return failure(stage, error);
	}
}

/** The supervisor can select a fixed sibling of the staged script, never supply a cwd path. */
export function checkWorkingDirectory(home: string, cwd: string, options: string[]) {
	if (!options.length) {
		assert.equal(cwd, home);
		return;
	}
	assert.deepEqual(options, ['checkout-cwd']);
	assert.equal(cwd, join(home, CHECKOUT_CWD));
}

if (import.meta.main) {
	const reply = await checkoutReply((enter) => {
		const home = import.meta.dirname;
		const checkout = process.argv[2];
		assert(checkout && isAbsolute(checkout));
		assert(basename(dirname(home)).startsWith('lore-verification-'));
		assert(import.meta.filename === join(dirname(home), 'home/checkout.mts'));
		assert(process.env.HOME === home);
		assert(process.env.XDG_CONFIG_HOME === join(home, '.config'));
		checkWorkingDirectory(home, process.cwd(), process.argv.slice(3));
		return runCheckout(home, checkout, enter);
	});
	try {
		assert.equal(writeSync(1, reply), reply.length);
	} catch {
		process.exitCode = 1;
	}
}
