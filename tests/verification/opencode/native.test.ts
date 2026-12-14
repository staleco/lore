import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { PrivateTree } from './environment.ts';
import { preflight } from './native.ts';

// Never run the native command or open a listener, including on an eligible Mac.
const host = vi.hoisted(() => ({
	platform: vi.fn(() => 'darwin'),
	arch: vi.fn(() => 'x64'),
	binary: vi.fn(() => ({ isFile: () => true, uid: 0n, mode: 0o755n })),
	spawn: vi.fn(),
	createServer: vi.fn(),
}));
vi.mock('node:os', async (original) => ({
	...(await original()),
	platform: host.platform,
	arch: host.arch,
}));
vi.mock('node:child_process', () => ({ spawn: host.spawn }));
vi.mock('node:net', () => ({ createServer: host.createServer }));
vi.mock('../../../src/registry/location.ts', async (original) => {
	const location = await original<typeof Location>();
	return {
		...location,
		inspect: (path: string) =>
			path === '/usr/bin/sandbox-exec' ? host.binary() : location.inspect(path),
	};
});

const OPT_IN = ['--native-preflight'];

function setup() {
	const controller = new AbortController();
	const server = Object.assign(new EventEmitter(), {
		listen: vi.fn(() => queueMicrotask(() => server.emit('listening'))),
		address: () => ({ address: '127.0.0.1', port: 50123 }),
		close: vi.fn(() => queueMicrotask(() => server.emit('close'))),
		unref: vi.fn(),
	});
	host.createServer
		.mockReset()
		.mockImplementation((accept: () => void) => server.on('connection', accept));
	const child = Object.assign(new EventEmitter(), {
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => queueMicrotask(() => child.emit('close', null))),
		unref: vi.fn(),
	});
	const checks = vi.spyOn(PrivateTree.prototype, 'check');
	const started = Promise.withResolvers<PrivateTree>();
	host.spawn.mockReset().mockImplementation(() => {
		const tree = checks.mock.contexts.at(-1);
		if (!(tree instanceof PrivateTree)) throw new Error('No verified test tree.');
		started.resolve(tree);
		return child;
	});
	const run = (args = OPT_IN, env = {}) => {
		// Simulate the eligibility check only. PrivateTree must check the real fixture owner.
		vi.spyOn(process, 'geteuid').mockReturnValueOnce(501);
		return preflight(args, env, controller.signal);
	};
	return { child, server, controller, run, started: started.promise };
}

it('refuses missing consent, extra targets, injected configuration and unsupported hosts before I/O', async () => {
	const { run, controller } = setup();
	for (const args of [[], ['--live'], [...OPT_IN, '--home', '/elsewhere'], [...OPT_IN, '--server']])
		expect((await run(args)).outcome).toBe('refused');
	const overrides = [
		'OPENCODE_SERVICE_URL',
		'OPENCODE_CONFIG',
		'OPENCODE_DB',
		'NODE_OPTIONS',
		'DYLD_INSERT_LIBRARIES',
	];
	for (const key of overrides)
		expect((await run(OPT_IN, { [key]: 'private' })).outcome).toBe('refused');
	host.platform.mockReturnValueOnce('linux');
	expect((await run()).outcome).toBe('refused');
	host.arch.mockReturnValueOnce('arm64');
	expect((await run()).outcome).toBe('refused');
	host.binary.mockReturnValueOnce({ isFile: () => true, uid: 0n, mode: 0o777n });
	expect((await run()).outcome).toBe('refused');
	controller.abort();
	expect((await run()).outcome).toBe('refused');
	expect(host.createServer).not.toHaveBeenCalled();
	expect(host.spawn).not.toHaveBeenCalled();
});

it('launches only the staged probe with fresh state and leaves live support blocked on success', async () => {
	const { run, started, child, server } = setup();
	const result = run(OPT_IN, { HOME: '/elsewhere', TOKEN: 'synthetic-secret' });
	const { root } = await started;
	const home = join(root, 'home');
	expect(server.listen).toHaveBeenCalledWith({ host: '127.0.0.1', port: 0, exclusive: true });
	expect(host.spawn).toHaveBeenCalledExactlyOnceWith(
		'/usr/bin/sandbox-exec',
		expect.arrayContaining([
			`HOME=${home}`,
			`CONTROL=${join(home, 'control')}`,
			expect.stringContaining('(deny default)'),
			join(home, 'probe.mts'),
			'50123',
		]),
		{
			cwd: home,
			env: {
				HOME: home,
				XDG_CONFIG_HOME: join(home, '.config'),
				XDG_DATA_HOME: join(home, 'data'),
				XDG_STATE_HOME: join(home, 'state'),
				XDG_CACHE_HOME: join(home, 'cache'),
				XDG_RUNTIME_DIR: join(home, 'runtime'),
				TMPDIR: join(home, 'tmp'),
			},
			stdio: 'pipe',
		},
	);
	expect(readFileSync(join(root, 'opencode.json'), 'utf8')).toBe('{}');
	child.stdout.write('pa');
	child.stdout.write('ss\n');
	child.emit('close', 0);
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		outcome: 'pass',
		steps: { probe: 'pass', closure: 'pass', cleanup: 'pass' },
	});
	expect(server.close).toHaveBeenCalledOnce();
	expect(existsSync(root)).toBe(false);
});

it.each(['launch', 'stderr', 'overflow', 'invalid', 'exit', 'connection', 'cancel', 'timeout'])(
	'fails privately on %s and removes confirmed fixtures after closure',
	async (scenario) => {
		const { run, child, started, server, controller } = setup();
		const timeout = new AbortController();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
		const result = run();
		const { root } = await started;
		if (scenario === 'launch') child.emit('error', new Error('private'));
		if (scenario === 'stderr') child.stderr.write('private');
		if (scenario === 'overflow') child.stdout.write('private'.repeat(20));
		if (scenario === 'connection') server.emit('connection', { destroy: vi.fn() });
		if (scenario === 'cancel') controller.abort(new Error('private'));
		if (scenario === 'timeout') timeout.abort();
		if (scenario === 'invalid' || scenario === 'exit') {
			child.stdout.write(scenario === 'invalid' ? 'pass\nprivate' : 'pass\n');
			child.emit('close', scenario === 'exit' ? 1 : 0);
		} else expect(child.kill).toHaveBeenCalledWith('SIGKILL');
		const report = await result;
		expect(report).toMatchObject({ outcome: 'fail', steps: { closure: 'pass', cleanup: 'pass' } });
		expect(JSON.stringify(report)).not.toContain('private');
		expect(existsSync(root)).toBe(false);
	},
);

it('reports the failed operation even when the probe process exits cleanly', async () => {
	const { run, child, started } = setup();
	const result = run();
	await started;
	child.stdout.write('write\n');
	child.emit('close', 0);
	expect(await result).toMatchObject({
		outcome: 'fail',
		steps: { probe: 'write', closure: 'pass', cleanup: 'pass' },
	});
});

it('preserves unexpected files and treats incomplete cleanup as failure', async () => {
	const { run, child, started } = setup();
	const result = run();
	const tree = await started;
	const extra = join(tree.root, 'unexpected');
	writeFileSync(extra, 'private', { flag: 'wx' });
	onTestFinished(() => {
		unlinkSync(extra);
		tree.remove();
	});
	child.stdout.write('pass\n');
	child.emit('close', 0);
	expect(await result).toMatchObject({
		outcome: 'fail',
		steps: { probe: 'pass', cleanup: 'fail' },
	});
	expect(readFileSync(extra, 'utf8')).toBe('private');
});

it('retains the tree when a forced stop never confirms closure', async () => {
	const { run, child, started, controller } = setup();
	const result = run();
	const tree = await started;
	onTestFinished(() => tree.remove());
	vi.useFakeTimers();
	onTestFinished(() => {
		vi.useRealTimers();
	});
	child.kill.mockImplementationOnce(() => {});
	controller.abort();
	await vi.advanceTimersByTimeAsync(2_100);
	expect(await result).toMatchObject({
		outcome: 'fail',
		steps: { closure: 'fail', cleanup: 'not run' },
	});
	expect(existsSync(tree.root)).toBe(true);
});
