import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { expect, it, onTestFinished, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { boundary } from './boundary.ts';
import { checkoutReply } from './checkoutProbe.ts';
import { CHECKOUT_FILES, MCP_FILES } from './checkoutProfile.ts';
import { PrivateTree } from './environment.ts';
import { fixtures } from './fixtures.ts';
import { prepareCheckout } from './nativeLaunch.ts';
import { helper } from './observerHost.ts';
import { checkReadOnlyProfile } from './profileAssertions.ts';

const ROOT = join(import.meta.dirname, '../../..');
const PLUGIN = 'src/clients/opencode/plugin.ts';
const FLAGS = ['--native-boundary', '--checkout-access-experiment'];
const CWD_FLAGS = ['--native-boundary', '--checkout-cwd-experiment'];
const os = vi.hoisted(() => ({
	spawn: vi.fn<(file: string, args: string[], options: unknown) => unknown>(),
	eligible: vi.fn(() => true),
	source: 'original',
}));
vi.mock('node:child_process', () => ({ spawn: os.spawn }));
vi.mock('node:net', () => ({ createConnection: vi.fn(), createServer: vi.fn() }));
vi.mock('./native.ts', () => ({ eligible: os.eligible, SANDBOX: '/usr/bin/sandbox-exec' }));
vi.mock('../../../src/registry/location.ts', async (original) => {
	const api = await original<typeof Location>();
	return {
		...api,
		inspect(path: string) {
			const stats = api.inspect(path);
			if (!stats || !path.endsWith('/src/clients/opencode/plugin.ts')) return stats;
			if (os.source === 'missing') return;
			if (os.source === 'link') stats.isFile = () => false;
			if (os.source === 'changed') stats.ino++;
			return stats;
		},
	};
});

/** Discover imports in tests only. Reject every unreviewed target before opening it. */
it.each([
	{ name: 'adapter', roots: [PLUGIN, 'tests/helpers/openCodeContext.ts'], grants: CHECKOUT_FILES },
	{ name: 'server', roots: ['src/mcp/server.ts'], grants: MCP_FILES },
])('limits $name source grants to its runtime graph and manifest', ({ roots, grants }) => {
	const files = new Set(roots);
	for (const file of files) {
		expect(grants).toContain(file);
		if (file === 'package.json') continue;
		const { outputText } = ts.transpileModule(readFileSync(join(ROOT, file), 'utf8'), {
			fileName: file,
			compilerOptions: {
				module: ts.ModuleKind.ESNext,
				target: ts.ScriptTarget.ESNext,
				verbatimModuleSyntax: true,
			},
		});
		for (const { fileName } of ts.preProcessFile(outputText, true, true).importedFiles) {
			if (isBuiltin(fileName)) continue;
			expect(fileName).toMatch(/^\.\.?\//);
			files.add(join(dirname(file), fileName));
		}
	}
	files.add('package.json');
	expect([...grants].sort()).toEqual([...files].sort());
});

function setup() {
	const child = helper();
	const cancel = new AbortController();
	const checks = vi.spyOn(PrivateTree.prototype, 'check');
	os.source = 'original';
	os.spawn.mockReset().mockReturnValue(child);
	const root = () => {
		const tree = checks.mock.contexts.at(-1);
		if (!(tree instanceof PrivateTree)) throw new Error('No disposable tree.');
		return tree.root;
	};
	onTestFinished(() => {
		os.source = 'original';
		if (checks.mock.calls.length) rmSync(root(), { recursive: true, force: true });
	});
	const run = (args = FLAGS, env = {}) => boundary(args, env, cancel.signal);
	return { run, child, root, cancel, checks };
}

it('rejects combined flags, custom roots, overrides and ineligible hosts before setup', async () => {
	const { run, checks, cancel } = setup();
	for (const flags of [FLAGS, CWD_FLAGS]) {
		for (const args of [flags.slice(1), [...flags, '--live'], [...flags, '/private']]) {
			expect((await run(args)).outcome).toBe('refused');
		}
		expect((await run(flags, { BUN_OPTIONS: 'private' })).outcome).toBe('refused');
	}
	expect((await run([...FLAGS, ...CWD_FLAGS.slice(1)])).outcome).toBe('refused');
	os.eligible.mockReturnValueOnce(false);
	expect((await run()).outcome).toBe('refused');
	cancel.abort();
	expect((await run()).outcome).toBe('refused');
	expect(checks).not.toHaveBeenCalled();
	expect(os.spawn).not.toHaveBeenCalled();
});

function checkProfile(args: string[], root: string, extraReads: string[]) {
	const { reads, metadata } = checkReadOnlyProfile(args, root);
	expect(reads.sort()).toEqual(
		[
			...CHECKOUT_FILES.map((name) => join(ROOT, name)),
			join(root, 'home/checkout.mts'),
			join(root, 'home/.config/lore/projects.json'),
			join(root, 'atlas/settings/policy.json'),
			join(root, 'meridian/settings/policy.json'),
			...extraReads,
		].sort(),
	);
	expect(metadata).toContain(join(root, 'atlas/src/nested/.git'));
	expect(metadata).toContain(join(root, 'meridian/docs'));
}

it.each(['checkout', 'checkout-cwd'])('confines and cleans up one %s probe', async (trial) => {
	const { child, root, run } = setup();
	const isolated = trial === 'checkout-cwd';
	const pending = run(isolated ? CWD_FLAGS : FLAGS);
	expect(os.spawn).toHaveBeenCalledOnce();
	const call = os.spawn.mock.calls[0];
	if (!call) throw new Error('Missing launch.');
	const [file, args, options] = call;
	const home = join(root(), 'home');
	const cwd = join(home, 'cwd');
	if (isolated) expect(readdirSync(cwd)).toEqual([]);
	else expect(existsSync(cwd)).toBe(false);
	expect(file).toBe('/usr/bin/sandbox-exec');
	expect(options).toMatchObject({
		cwd: isolated ? cwd : home,
		env: { HOME: home },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	const expected = ['--preserve-symlinks-main', join(home, 'checkout.mts'), ROOT];
	if (isolated) expected.push('checkout-cwd');
	expect(args.slice(-expected.length)).toEqual(expected);
	checkProfile(args, root(), isolated ? [cwd] : []);
	child.stdout.write('pa');
	expect(existsSync(home)).toBe(true);
	child.complete('ss\n');
	expect(await pending).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: {
			trial,
			phase: 'shutdown',
			checkout: 'pass',
			controls: 'pass',
			closure: 'pass',
			cleanup: 'pass',
		},
	});
	expect(existsSync(root())).toBe(false);
});

it.each(['count', 'bytes'])('rejects excess path parameter %s before spawning', (limit) => {
	const tree = new PrivateTree();
	onTestFinished(() => tree.remove());
	const data = fixtures(tree);
	const extra = limit === 'count' ? 'deep/'.repeat(128) : 'x'.repeat(32 * 1024);
	data.denied.push(join(tree.root, extra));
	expect(() => prepareCheckout(data)).toThrow();
});

it.each(['missing', 'link'])('refuses a %s in the reviewed source list', async (state) => {
	const { run } = setup();
	os.source = state;
	expect(await run()).toMatchObject({ outcome: 'fail', steps: { checkout: 'sources' } });
	expect(os.spawn).not.toHaveBeenCalled();
});

it.each(['source', 'registry', 'cwd'])('rejects success after a changed %s', async (change) => {
	const { run, root, child } = setup();
	const pending = run(change === 'cwd' ? CWD_FLAGS : FLAGS);
	if (change === 'source') os.source = 'changed';
	if (change === 'registry')
		writeFileSync(join(root(), 'home/.config/lore/projects.json'), 'private');
	const extra = join(root(), 'home/cwd/unexpected');
	if (change === 'cwd') writeFileSync(extra, 'private', { flag: 'wx' });
	child.complete('pass\n');
	expect(await pending).toMatchObject({
		outcome: 'fail',
		steps: { checkout: 'sources', closure: 'pass', cleanup: 'not run' },
	});
	expect(existsSync(root())).toBe(true);
	if (change === 'cwd') expect(readFileSync(extra, 'utf8')).toBe('private');
});

it('reports a sanitized probe failure only after closure and keeps the fixtures', async () => {
	const { run, child, root } = setup();
	const pending = run();
	const failure = Object.assign(new Error(root()), {
		code: 'EPERM',
		syscall: 'open',
		path: root(),
	});
	const reply = await checkoutReply((enter) => {
		enter('adapter-import');
		throw failure;
	});
	child.stdout.write(reply);
	expect(existsSync(root())).toBe(true);
	child.emit('close', 0, null);
	const report = await pending;
	expect(report).toMatchObject({
		outcome: 'fail',
		live: 'blocked',
		steps: {
			checkout: 'adapter-import',
			checkoutError: 'EPERM',
			operation: 'open',
			phase: 'shutdown',
			closure: 'pass',
			controls: 'fail',
			cleanup: 'not run',
		},
	});
	expect(JSON.stringify(report)).not.toContain(root());
	expect(existsSync(root())).toBe(true);
});

it.each(['metadata', 'protection', 'linked', 'inactive'])('retains the %s stage', async (stage) => {
	const { run, child } = setup();
	const pending = run();
	child.complete(`!${stage}:ERR_ASSERTION:unknown\n`);
	expect(await pending).toMatchObject({
		outcome: 'fail',
		steps: { checkout: stage, checkoutError: 'ERR_ASSERTION', operation: 'unknown' },
	});
});

it.each([
	'!imports\n',
	'pass\nprivate',
	'!private:EPERM:open\n',
	'!helper-import:private:open\n',
	'!metadata:EPERM:private\n',
	'!init:EPERM:open:private\n',
	'!init:EPERM:open\r\n',
	'!init:EPERM:open\npass\n',
])('rejects malformed or unrecognized checkout replies (case %#)', async (text) => {
	const { run, child, root } = setup();
	const pending = run();
	child.complete(text);
	const report = await pending;
	expect(report).toMatchObject({
		outcome: 'fail',
		steps: { checkout: 'invalid', controls: 'fail' },
	});
	expect(report.steps).not.toHaveProperty('checkoutError');
	expect(report.steps).not.toHaveProperty('operation');
	expect(JSON.stringify(report)).not.toContain('private');
	expect(JSON.stringify(report)).not.toContain(root());
});

it.each(['stderr', 'overflow', 'cancel', 'timeout'])('stops the probe on %s', async (reason) => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const { run, child, root, cancel } = setup();
	const pending = run();
	if (reason === 'stderr') child.stderr.write('private');
	if (reason === 'overflow') child.stdout.write('x'.repeat(65));
	if (reason === 'cancel') cancel.abort();
	if (reason === 'timeout') await vi.advanceTimersByTimeAsync(10_001);
	else child.emit('close', 0, null);
	const closure = reason === 'timeout' ? 'fail' : 'pass';
	expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	expect(await pending).toMatchObject({
		outcome: 'fail',
		steps: { closure, cleanup: 'not run', checkout: 'launch' },
	});
	expect(existsSync(root())).toBe(true);
});
