import { constants, rmSync, type PathLike, type StatOptions } from 'node:fs';
import type * as FileSystem from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { openCodePlugin } from '../../../src/clients/opencode/plugin.ts';
import { openCodeContext } from '../../helpers/openCodeContext.ts';
import {
	checkLocations,
	checkProtection,
	checkWorkingDirectory,
	checkoutReply,
	runCheckout,
} from './checkoutProbe.ts';
import { PrivateTree } from './environment.ts';
import { fixtures } from './fixtures.ts';
import { prepareCheckout } from './nativeLaunch.ts';

const ROOT = join(import.meta.dirname, '../../..');
const controls = vi.hoisted(() => ({
	open: vi.fn<(path: string, flags: number) => number>(),
	active: false,
	inaccessible: '',
	close: vi.fn<(fd: number) => void>(),
}));

// Intercept negative opens only. The real adapter reads the disposable registry and policies.
vi.mock('node:fs', async (original) => {
	const fs = await original<typeof FileSystem>();
	return {
		...fs,
		openSync(path: PathLike, flags: number | string, mode?: number) {
			if (controls.active && typeof path === 'string' && typeof flags === 'number') {
				if (flags & fs.constants.O_WRONLY || /(?:common\.md|opencode\.json)$/.test(path)) {
					return controls.open(path, flags);
				}
			}
			return fs.openSync(path, flags, mode);
		},
		closeSync(fd: number) {
			if (fd === -1) return controls.close(fd);
			fs.closeSync(fd);
		},
		lstatSync(path: PathLike, options?: StatOptions) {
			if (path === controls.inaccessible) throw error('EACCES');
			return fs.lstatSync(path, options);
		},
	};
});

function error(code: string) {
	return Object.assign(new Error('private'), { code });
}

function setup() {
	const tree = new PrivateTree();
	onTestFinished(() => {
		controls.active = false;
		controls.inaccessible = '';
		rmSync(tree.root, { recursive: true, force: true });
	});
	const data = fixtures(tree);
	prepareCheckout(data);
	controls.active = true;
	controls.open.mockReset().mockImplementation((_path, flags) => {
		throw error(flags & constants.O_WRONLY ? 'EPERM' : 'EACCES');
	});
	const stages: string[] = [];
	const run = () => runCheckout(data.env.HOME, ROOT, (stage) => stages.push(stage));
	return { data, tree, stages, run };
}

it('imports the real adapter, verifies both linked launches and leaves four locations inactive', async () => {
	const { run, tree, stages, data } = setup();
	await run();
	expect(stages).toEqual([
		'adapter-import',
		'helper-import',
		'exports',
		'construct',
		'metadata',
		'protection',
		'linked',
		'inactive',
	]);
	const reads = controls.open.mock.calls.filter(([, flags]) => !(flags & constants.O_WRONLY));
	expect(reads.map(([path]) => path)).toEqual([
		join(tree.root, 'opencode.json'),
		data.settings,
		join(data.atlas.registration.docsRoot, 'common.md'),
		join(data.meridian.registration.docsRoot, 'common.md'),
	]);
	const writes = controls.open.mock.calls.filter(([, flags]) => flags & constants.O_WRONLY);
	expect(writes.map(([path]) => path)).toEqual([
		join(data.env.HOME, 'checkout.mts'),
		join(data.directory, 'projects.json'),
		data.atlas.registration.policyPath,
		data.meridian.registration.policyPath,
	]);
	for (const [, flags] of writes) expect(flags & (constants.O_TRUNC | constants.O_CREAT)).toBe(0);
	controls.active = false;
	tree.remove();
});

it('distinguishes an initialization error from an import denial without revealing the path', async () => {
	const failure = Object.assign(error('EPERM'), { syscall: 'uv_cwd', path: '/private/home' });
	const reply = await checkoutReply(() => {
		throw failure;
	});
	expect(reply).toBe('!init:EPERM:uv_cwd\n');
});

it('binds each checkout mode to its exact working directory before importing the adapter', () => {
	const home = '/synthetic/home';
	const cwd = join(home, 'cwd');
	const option = ['checkout-cwd'];
	checkWorkingDirectory(home, home, []);
	checkWorkingDirectory(home, cwd, option);
	expect(() => checkWorkingDirectory(home, home, option)).toThrow();
	expect(() => checkWorkingDirectory(home, cwd, [])).toThrow();
	expect(() => checkWorkingDirectory(home, `${cwd}-other`, option)).toThrow();
	expect(() => checkWorkingDirectory(home, cwd, [cwd])).toThrow();
	expect(() => checkWorkingDirectory(home, cwd, [...option, cwd])).toThrow();
});

it.each([
	['adapter', '!adapter-import:EACCES:lstat\n'],
	['helper', '!helper-import:ERR_MODULE_NOT_FOUND:unknown\n'],
	['exports', '!exports:ERR_ASSERTION:unknown\n'],
	['construction', '!construct:syntax:unknown\n'],
])('identifies a failure during %s before any workspace checks', async (fault, expected) => {
	const load = vi.fn<(url: string) => Promise<unknown>>();
	if (fault === 'adapter') {
		load.mockRejectedValueOnce(Object.assign(error('EACCES'), { syscall: 'lstat', path: ROOT }));
	} else {
		const plugin = () => {
			throw new SyntaxError('private');
		};
		load.mockResolvedValueOnce({ openCodePlugin: plugin });
		if (fault === 'helper') load.mockRejectedValueOnce(error('ERR_MODULE_NOT_FOUND'));
		else load.mockResolvedValueOnce(fault === 'exports' ? {} : { openCodeContext });
	}
	const reply = await checkoutReply((enter) => runCheckout('/synthetic/home', ROOT, enter, load));
	expect(reply).toBe(expected);
});

it('ignores private fields, misleading messages and accessors on thrown values', async () => {
	const getter = vi.fn(() => 'open');
	const failure = Object.defineProperty(error('/private/file'), 'syscall', { get: getter });
	failure.message = 'EPERM: operation not permitted, open /private/file';
	for (const value of [failure, 'private', Object.assign(error('private'), { syscall: ROOT })]) {
		const reply = await checkoutReply(vi.fn<() => Promise<void>>().mockRejectedValue(value));
		expect(reply).toBe('!init:other:unknown\n');
	}
	expect(getter).not.toHaveBeenCalled();
});

it.each([
	'atlas/src/nested/.git',
	'offline/missing.json',
	'home/.config/.git',
	'meridian/src/.git',
])('does not confuse inaccessible metadata with absence: %s', async (path) => {
	const { run, tree, stages } = setup();
	controls.inaccessible = join(tree.root, path);
	await expect(run()).rejects.toThrow();
	expect(stages).not.toContain('inactive');
});

it.each(['ENOENT', 'ELOOP', 'allowed'])('rejects an inconclusive access control: %s', (result) => {
	const { data } = setup();
	controls.open.mockImplementationOnce(() => {
		if (result === 'allowed') return -1;
		throw error(result);
	});
	expect(() => checkProtection(data.env.HOME)).toThrow();
	if (result === 'allowed') expect(controls.close).toHaveBeenCalledWith(-1);
});

it.each(['different launch', 'not disposed', 'remote fallback'])(
	'detects a faulty transform: %s',
	async (fault) => {
		const { data, tree } = setup();
		const paths = { node: process.execPath, server: 'synthetic', config: data.env.XDG_CONFIG_HOME };
		const plugin = openCodePlugin(paths);
		const setupPlugin = plugin.setup.bind(plugin);
		plugin.setup = async (ctx) => {
			if (fault === 'remote fallback' && ctx.location.workspaceID) {
				return setupPlugin({ ...ctx, location: { directory: ctx.location.directory } });
			}
			if (fault === 'different launch') {
				return setupPlugin({ ...ctx, location: { directory: data.meridian.workspace } });
			}
			const dispose = await setupPlugin(ctx);
			return fault === 'not disposed' ? () => Promise.resolve() : dispose;
		};
		const adapter = { plugin, location: openCodeContext };
		await expect(checkLocations(adapter, paths, tree.root, vi.fn())).rejects.toThrow();
	},
);
