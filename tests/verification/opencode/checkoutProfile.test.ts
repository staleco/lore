import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { expect, it, onTestFinished, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { boundary } from './boundary.ts';
import { CHECKOUT_FILES } from './checkoutProfile.ts';
import { PrivateTree } from './environment.ts';
import { fixtures } from './fixtures.ts';
import { prepareCheckout } from './nativeLaunch.ts';
import { helper } from './observerHost.ts';

const ROOT = join(import.meta.dirname, '../../..');
const PLUGIN = 'src/clients/opencode/plugin.ts';
const FLAGS = ['--native-boundary', '--checkout-access-experiment'];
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
it('allows exactly the runtime graph, location helper and package manifest', () => {
	const files = new Set([PLUGIN, 'tests/helpers/openCodeContext.ts']);
	for (const file of files) {
		expect(CHECKOUT_FILES).toContain(file);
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
	expect([...CHECKOUT_FILES].sort()).toEqual([...files, 'package.json'].sort());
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
	for (const args of [FLAGS.slice(1), [...FLAGS, '--live'], [...FLAGS, '/private']]) {
		expect((await run(args)).outcome).toBe('refused');
	}
	expect((await run(FLAGS, { BUN_OPTIONS: 'private' })).outcome).toBe('refused');
	os.eligible.mockReturnValueOnce(false);
	expect((await run()).outcome).toBe('refused');
	cancel.abort();
	expect((await run()).outcome).toBe('refused');
	expect(checks).not.toHaveBeenCalled();
	expect(os.spawn).not.toHaveBeenCalled();
});

function grants(args: string[], line: string) {
	const params = new Map<string, string>();
	for (const arg of args) {
		const index = arg.indexOf('=');
		if (index > 0) params.set(arg.slice(0, index), arg.slice(index + 1));
	}
	return [...line.matchAll(/\(literal \(param "(PATH\d+)"\)\)/g)].map((match) =>
		params.get(match[1] ?? ''),
	);
}

function checkProfile(args: string[], root: string) {
	const profile = args[args.indexOf('-p') + 1];
	if (!profile) throw new Error('Missing sandbox profile.');
	expect(profile).toContain('(deny default)');
	expect(profile).not.toContain(ROOT);
	expect(profile).not.toContain(root);
	expect(profile).not.toMatch(/process-fork|network-|file-write-(?!data)/);
	expect(profile.match(/\(subpath [^)]+\)/g)).toEqual([
		'(subpath "/usr/lib")',
		'(subpath "/System/Library")',
	]);
	const lines = profile.split('\n');
	expect(lines.filter((line) => line.includes('file-write'))).toEqual([
		'(allow file-read* file-write-data (literal "/dev/null"))',
	]);
	const reads = grants(
		args,
		lines.find((line) => line.startsWith('(allow file-read-data file')) ?? '',
	);
	expect(reads.sort()).toEqual(
		[
			...CHECKOUT_FILES.map((name) => join(ROOT, name)),
			join(root, 'home/checkout.mts'),
			join(root, 'home/.config/lore/projects.json'),
			join(root, 'atlas/settings/policy.json'),
			join(root, 'meridian/settings/policy.json'),
		].sort(),
	);
	checkMetadata(args, lines, root);
}

function checkMetadata(args: string[], lines: string[], root: string) {
	const metadata = grants(
		args,
		lines.find((line) => line.startsWith('(allow file-read-metadata')) ?? '',
	);
	for (let path = join(root, 'home/.config/lore'); path !== '/'; path = dirname(path)) {
		expect(metadata).toContain(path);
		expect(metadata).toContain(join(path, '.git'));
	}
	expect(metadata).toContain(join(root, 'atlas/src/nested/.git'));
	expect(metadata).toContain(join(root, 'meridian/docs'));
	expect(metadata).not.toContain(join(ROOT, '.git'));
	expect(metadata).not.toContain(join(root, 'opencode.json'));
}

it('launches a single restricted probe and cleans up only after its exact reply and closure', async () => {
	const { child, root, run } = setup();
	const pending = run();
	expect(os.spawn).toHaveBeenCalledOnce();
	const call = os.spawn.mock.calls[0];
	if (!call) throw new Error('Missing launch.');
	const [file, args, options] = call;
	const home = join(root(), 'home');
	expect(file).toBe('/usr/bin/sandbox-exec');
	expect(options).toMatchObject({
		cwd: home,
		env: { HOME: home },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	expect(args.slice(-3)).toEqual(['--preserve-symlinks-main', join(home, 'checkout.mts'), ROOT]);
	checkProfile(args, root());
	child.stdout.write('pa');
	expect(existsSync(home)).toBe(true);
	child.complete('ss\n');
	expect(await pending).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: {
			trial: 'checkout',
			phase: 'shutdown',
			checkout: 'pass',
			controls: 'pass',
			closure: 'pass',
			cleanup: 'pass',
		},
	});
	expect(existsSync(home)).toBe(false);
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

it.each(['source', 'registry'])('rejects a passing reply after a changed %s', async (change) => {
	const { run, root, child } = setup();
	const pending = run();
	if (change === 'source') os.source = 'changed';
	else writeFileSync(join(root(), 'home/.config/lore/projects.json'), 'private');
	child.complete('pass\n');
	expect(await pending).toMatchObject({
		outcome: 'fail',
		steps: { checkout: 'sources', closure: 'pass', cleanup: 'not run' },
	});
	expect(existsSync(root())).toBe(true);
});

it.each([
	['!metadata\n', 'metadata'],
	['!protection\n', 'protection'],
	['!linked\n', 'linked'],
	['!inactive\n', 'inactive'],
	['!imports\n', 'imports'],
	['pass\nprivate', 'invalid'],
	['!private\n', 'invalid'],
])('accepts only fixed checkout labels (case %#)', async (text, stage) => {
	const { run, child, root } = setup();
	const pending = run();
	child.complete(text);
	const report = await pending;
	expect(report).toMatchObject({ outcome: 'fail', steps: { checkout: stage, controls: 'fail' } });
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
