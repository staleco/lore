import {
	chmodSync,
	existsSync,
	linkSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	truncateSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { boundary } from './boundary.ts';
import { PrivateTree } from './environment.ts';
import { fixtures } from './fixtures.ts';
import { prepareStorage } from './nativeLaunch.ts';
import { helper } from './observerHost.ts';
import { verifyStorage } from './storageInventory.ts';
import { STORAGE, storageReceipt, writeStorage } from './storageProbe.ts';

// Exercise the real disposable filesystem. Never start a sandbox, client or listener.
const os = vi.hoisted(() => ({
	spawn: vi.fn<(file: string, args: string[], options: unknown) => unknown>(),
	eligible: vi.fn(() => true),
	foreign: vi.fn<(ino: bigint) => boolean>(() => false),
}));
vi.mock('node:child_process', () => ({ spawn: os.spawn }));
vi.mock('node:net', () => ({ createServer: vi.fn(), createConnection: vi.fn() }));
vi.mock('./native.ts', () => ({ eligible: os.eligible, SANDBOX: '/usr/bin/sandbox-exec' }));
vi.mock('../../../src/registry/location.ts', async (original) => {
	const api = await original<typeof Location>();
	return {
		...api,
		owned: (stats: Parameters<typeof api.owned>[0]) => !os.foreign(stats.ino) && api.owned(stats),
	};
});

const FLAGS = ['--native-boundary', '--private-storage-experiment'];
const DB = 'data/opencode/opencode.db';
const LAST = 'tmp/opencode/scratch';

function setup() {
	const cancel = new AbortController();
	const child = helper();
	const checks = vi.spyOn(PrivateTree.prototype, 'check');
	let root = '';
	os.foreign.mockReset();
	os.spawn.mockReset().mockImplementation(() => {
		const tree = checks.mock.contexts.at(-1);
		if (!(tree instanceof PrivateTree)) throw new Error('No verified fixture.');
		root = tree.root;
		return child;
	});
	onTestFinished(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});
	const run = (args = FLAGS, env = {}) => boundary(args, env, cancel.signal);
	const home = () => {
		if (!root) throw new Error('Missing disposable home.');
		return join(root, 'home');
	};
	return { cancel, child, run, home };
}

it('requires exact consent and an eligible host without environment overrides', async () => {
	const { run } = setup();
	for (const args of [
		[...FLAGS, '--live'],
		[...FLAGS, '--private-server-experiment'],
		FLAGS.slice(1),
	]) {
		expect(await run(args)).toMatchObject({ outcome: 'refused' });
	}
	expect(await run(FLAGS, { NODE_OPTIONS: 'private' })).toMatchObject({ outcome: 'refused' });
	os.eligible.mockReturnValueOnce(false);
	expect(await run()).toMatchObject({ outcome: 'refused' });
	expect(os.spawn).not.toHaveBeenCalled();
});

function expectRestrictedLaunch(home: string) {
	expect(os.spawn).toHaveBeenCalledOnce();
	const call = os.spawn.mock.calls[0];
	if (!call) throw new Error('No launch.');
	const [file, args, options] = call;
	expect(file).toBe('/usr/bin/sandbox-exec');
	expect(options).toMatchObject({
		cwd: home,
		env: { HOME: home },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	expect(args.slice(-2)).toEqual(['--preserve-symlinks-main', join(home, 'storage.mts')]);
	const policy = args[args.indexOf('-p') + 1];
	expect(policy).toContain('(deny default)');
	expect(policy).not.toMatch(/process-fork|network-|file-write-unlink|CONTROL/);
	expect(policy).not.toContain(home);
	const writes = policy?.split('\n').filter((line) => line.includes('file-write'));
	expect(writes).toHaveLength(2);
	expect(writes?.[0]).toContain('(literal "/dev/null")');
	expect(writes?.[1]).not.toContain('subpath');
	for (const [i, [name]] of STORAGE.entries()) {
		expect(args).toContain(`FILE${i}=${join(home, name)}`);
		expect(writes?.[1]).toContain(`(literal (param "FILE${i}"))`);
	}
}

it('verifies the seven synthetic files only after closure and removes the disposable tree', async () => {
	const { run, child, home } = setup();
	const pending = run();
	const dir = home();
	expectRestrictedLaunch(dir);
	const receipt = writeStorage(dir);
	child.stdout.write(receipt);
	expect(readFileSync(join(dir, DB), 'utf8')).toBe('database');
	expect(readFileSync(join(dir, LAST), 'utf8')).toBe('temporary');
	child.emit('close', 0, null);
	expect(await pending).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: {
			trial: 'storage',
			phase: 'shutdown',
			controls: 'pass',
			closure: 'pass',
			inventory: 'pass',
			cleanup: 'pass',
		},
	});
	expect(existsSync(join(dir, '..'))).toBe(false);
});

function replace(path: string) {
	const bytes = readFileSync(path);
	writeFileSync(`${path}.new`, bytes, { flag: 'wx', mode: 0o600 });
	renameSync(`${path}.new`, path);
}

const CHANGES: [string, (home: string, path: string) => void][] = [
	['same-byte replacement', (_, path) => replace(path)],
	['missing file', (_, path) => unlinkSync(path)],
	['excess bytes', (_, path) => truncateSync(path, 1_000_000)],
	[
		'foreign owner',
		(_, path) => {
			const { ino } = lstatSync(path, { bigint: true });
			os.foreign.mockImplementation((id) => id === ino);
		},
	],
	['another link', (_, path) => linkSync(path, `${path}.link`)],
	['unexpected entry', (_, path) => writeFileSync(`${path}.extra`, 'private')],
	['unexpected depth', (_, path) => mkdirSync(`${path}.dir/child`, { recursive: true })],
	[
		'changed policy',
		(home) => writeFileSync(join(home, '../atlas/settings/policy.json'), 'private'),
	],
	[
		'symlink',
		(_, path) => {
			unlinkSync(path);
			symlinkSync('../../.config/lore/projects.json', path);
		},
	],
	[
		'replaced parent',
		(home) => {
			const parent = join(home, 'tmp/opencode');
			renameSync(parent, `${parent}.old`);
			symlinkSync(`${parent}.old`, parent);
		},
	],
];

it.each(CHANGES)('preserves all evidence on %s', async (_, change) => {
	const { run, child, home } = setup();
	const pending = run();
	const dir = home();
	const receipt = writeStorage(dir);
	change(dir, join(dir, LAST));
	child.complete(receipt);
	const result = await pending;
	expect(result).toMatchObject({
		outcome: 'fail',
		steps: { closure: 'pass', inventory: 'fail', cleanup: 'not run' },
	});
	expect(JSON.stringify(result)).not.toContain('private');
	expect(readFileSync(join(dir, DB), 'utf8')).toBe('database');
});

function prepared() {
	const tree = new PrivateTree();
	onTestFinished(() => rmSync(tree.root, { recursive: true, force: true }));
	const data = fixtures(tree);
	prepareStorage(data);
	const home = data.env.HOME;
	const receipt = Buffer.from(writeStorage(home));
	return { data, home, receipt };
}

it.each(['permissions', 'bytes'])('checks %s even if the identity receipt matches', (change) => {
	const { home, data } = prepared();
	const path = join(home, LAST);
	if (change === 'permissions') chmodSync(path, 0o644);
	else writeFileSync(path, 'different');
	const stats = STORAGE.map(([name]) => lstatSync(join(home, name), { bigint: true }));
	expect(() => verifyStorage(data, Buffer.from(storageReceipt(stats)))).toThrow();
});

it('rechecks the last file before deleting the first and refuses conflicting creation', () => {
	const { data, home, receipt } = prepared();
	const remove = verifyStorage(data, receipt);
	replace(join(home, LAST));
	expect(remove).toThrow();
	expect(() => writeStorage(home)).toThrow();
	expect(readFileSync(join(home, DB), 'utf8')).toBe('database');
});

it.each(['exit', 'stderr', 'overflow', 'cancel', 'truncated', 'forged'])(
	'withholds cleanup and raw output on %s',
	async (reason) => {
		const { run, child, home, cancel } = setup();
		const pending = run();
		const dir = home();
		const receipt = writeStorage(dir);
		if (reason === 'stderr') child.stderr.write('private');
		if (reason === 'overflow') child.stdout.write('x'.repeat(65));
		if (reason === 'cancel') cancel.abort();
		if (reason === 'truncated') child.complete('private');
		else if (reason === 'forged') child.complete('0'.repeat(64));
		else child.complete(receipt, reason === 'exit' ? 1 : 0);
		const report = await pending;
		expect(report).toMatchObject({
			outcome: 'fail',
			steps: { closure: 'pass', cleanup: 'not run' },
		});
		expect(JSON.stringify(report)).not.toContain('private');
		expect(existsSync(join(dir, DB))).toBe(true);
	},
);

it('bounds the leaf lifetime and keeps the tree if closure is unconfirmed', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const { run, child, home } = setup();
	const pending = run();
	const dir = home();
	child.stdout.write(writeStorage(dir));
	await vi.advanceTimersByTimeAsync(10_001);
	const report = await pending;
	child.emit('close', 0, null);
	expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	expect(report).toMatchObject({
		outcome: 'fail',
		steps: { closure: 'fail', inventory: 'not run', cleanup: 'not run' },
	});
	expect(existsSync(join(dir, LAST))).toBe(true);
});
