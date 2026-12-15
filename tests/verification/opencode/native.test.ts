import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { expectRestrictedLaunches, host, OPT_IN, setup } from './nativeHost.ts';

const PASS = '1234567pass\n';
const RECOVERED = { closure: 'pass', cleanup: 'pass' };
const ISOLATION = { phase: 'isolation', ...RECOVERED };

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

it('uses the same restricted launch for every check and leaves live support blocked', async () => {
	const { run, started, child, server } = setup();
	const result = run(OPT_IN, { HOME: '/elsewhere', TOKEN: 'synthetic-secret' });
	const { root } = await started;
	expect(server.listen).toHaveBeenCalledWith({ host: '127.0.0.1', port: 0, exclusive: true });
	expectRestrictedLaunches(join(root, 'home'));
	expect(readFileSync(join(root, 'opencode.json'), 'utf8')).toBe('{}');
	child.stdout.write('12');
	child.stdout.write('34567pa');
	child.stdout.write('ss\n');
	child.emit('close', 0);
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		outcome: 'pass',
		steps: { probe: 'pass', reached: 'child', ...ISOLATION },
	});
	expect(server.close).toHaveBeenCalledOnce();
	expect(existsSync(root)).toBe(false);
});

it.each([
	[0, 'version', 'v0.0.0\n', 0, 'invalid'],
	[1, 'javascript', '', 0, 'exit'],
	[1, 'javascript', 'private', 42, 'invalid'],
	[2, 'descriptor', '', 42, 'exit'],
	[2, 'descriptor', 'f', 0, 'invalid'],
	[3, 'stdout', 'fd\n', 0, 'invalid'],
	[3, 'stdout', 'js\n', 1, 'exit'],
	[4, 'typescript', PASS, 0, 'invalid'],
	[4, 'typescript', '', 0, 'empty'],
] as const)('stops after %i passes at %s (case %#)', async (prior, phase, reply, code, probe) => {
	const { run, started, child, server } = setup(prior);
	const result = run();
	const { root } = await started;
	expect(host.spawn).toHaveBeenCalledTimes(prior + 1);
	child.stdout.write(reply);
	child.emit('close', code);
	const report = await result;
	expect(report.outcome).toBe('fail');
	expect(report.steps).toEqual({ phase, probe, reached: 'none', ...RECOVERED });
	expect(host.spawn).toHaveBeenCalledTimes(prior + 1);
	expect(server.close).toHaveBeenCalledOnce();
	expect(existsSync(root)).toBe(false);
});

it.each([
	[0, 'version', '123'],
	[1, 'javascript', ''],
	[2, 'descriptor', 'fd\n'],
	[3, 'stdout', 'js\n'],
] as const)('stops privately on stderr after %i passes at %s', async (prior, phase, reply) => {
	const { run, started, child } = setup(prior);
	const result = run();
	await started;
	if (reply) child.stdout.write(reply);
	child.stderr.write('private');
	expect(child.kill).toHaveBeenCalledWith('SIGKILL');
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		outcome: 'fail',
		steps: { phase, probe: 'stderr', reached: 'none', ...RECOVERED },
	});
	expect(host.spawn).toHaveBeenCalledTimes(prior + 1);
});

it('does not renew the deadline or launch another check after it expires between children', async () => {
	const { run, started, child } = setup(1);
	const timeout = new AbortController();
	vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
	const result = run();
	await started;
	child.emit('close', 42);
	timeout.abort(new DOMException('private', 'TimeoutError'));
	expect((await result).steps).toEqual({
		phase: 'javascript',
		probe: 'timeout',
		reached: 'none',
		...RECOVERED,
	});
	expect(host.spawn).toHaveBeenCalledTimes(2);
});

it.each(['launch', 'stream', 'overflow', 'service', 'listener', 'cancelled', 'timeout'])(
	'preserves the first failure (%s) through forced shutdown and cleanup',
	async (scenario) => {
		const { run, child, started, server, controller } = setup();
		const timeout = new AbortController();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
		const result = run();
		const { root } = await started;
		if (scenario === 'launch') child.emit('error', new Error('private'));
		if (scenario === 'stream') child.stdout.emit('error', new Error('private'));
		if (scenario === 'overflow') child.stdout.write('private'.repeat(20));
		if (scenario === 'service') server.emit('connection', { destroy: vi.fn() });
		if (scenario === 'listener') server.emit('error', new Error('private'));
		if (scenario === 'cancelled') controller.abort(new Error('private'));
		if (scenario === 'timeout') timeout.abort(new DOMException('private', 'TimeoutError'));
		expect(child.kill).toHaveBeenCalledWith('SIGKILL');
		child.stderr.write('private');
		const report = await result;
		expect(report.outcome).toBe('fail');
		expect(report.steps).toMatchObject({ probe: scenario, ...RECOVERED });
		expect(JSON.stringify(report)).not.toContain('private');
		expect(existsSync(root)).toBe(false);
	},
);

it.each([
	['sandbox-exec: sandbox_apply: private', 'sandbox-apply'],
	['sandbox-exec: execvp() of /private', 'sandbox-exec'],
	['/usr/bin/sandbox-exec: line 3: private', 'sandbox-profile'],
	['sandbox-exec: private profile error', 'sandbox-stderr'],
	['dyld[123]: private', 'loader-stderr'],
	['\n#\n# Fatal error in private', 'runtime-fatal'],
	['# Fatal process out of memory: private', 'runtime-fatal'],
	['----- Native stack trace -----\nprivate', 'runtime-fatal'],
	['node[123]: pthread_create: private', 'runtime-thread'],
	[
		'  # node[123]: private\n  #  Assertion failed: (0) == (uv_thread_create(private))',
		'runtime-thread',
	],
	['# Assertion failed: (0) == (uv_loop_init(private))', 'runtime-loop'],
	['Failed to initialize loop: private', 'runtime-loop'],
	['Failed to initialize V8 Context: private', 'runtime-v8'],
	['# Fatal error in private\n# Failed to reserve virtual memory for CodeRange', 'runtime-v8'],
	['Warning: Failed to load system CA certificates off thread: private', 'node-warning'],
	['private uv_thread_create(private)', 'stderr'],
	[`# Assertion failed: ${'x'.repeat(512)} uv_loop_init(private)`, 'runtime-fatal'],
	['(node:123) ExperimentalWarning: private', 'node-warning'],
	['/private/bin/node: private', 'node-stderr'],
	['2026-12-14 12:34:56.000 node[123:456] private', 'node-stderr'],
	['Error: EACCES: private', 'permission'],
	['node:internal/fs\nError: EPERM: private', 'node-permission'],
	[`node:${'x'.repeat(512)} EPERM`, 'node-stderr'],
	['node:internal/modules: private', 'node-stderr'],
	['private sandbox-exec: sandbox_apply', 'stderr'],
	['pass\nprivate', 'stderr'],
])('redacts fragmented stderr (case %#)', async (diagnostic, expected) => {
	const { run, child, started } = setup();
	const result = run();
	await started;
	child.stdout.write('123');
	child.stderr.write(diagnostic.slice(0, 2));
	expect(child.kill).toHaveBeenCalledWith('SIGKILL');
	child.stderr.write(diagnostic.slice(2));
	child.stderr.write(' private');
	child.stdout.write('4');
	expect(child.kill).toHaveBeenCalledOnce();
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		outcome: 'fail',
		steps: { probe: expected, reached: 'read', ...ISOLATION },
	});
});

it('reports no observed stage for an unknown diagnostic before the first marker', async () => {
	const { run, child, started } = setup();
	const result = run();
	await started;
	child.stderr.write('private');
	expect((await result).steps).toEqual({ probe: 'stderr', reached: 'none', ...ISOLATION });
});

it.each([
	[0, PASS + 'x', 'invalid'],
	[0, 'pass\n', 'invalid'],
	[0, '123457pass\n', 'invalid'],
	[0, '12334567pass\n', 'invalid'],
	[0, '1234567', 'empty'],
	[0, 'timeout\n', 'invalid'],
	[0, '', 'empty'],
	[1, PASS, 'exit'],
	[null, PASS, 'terminated'],
	[2, '1fail\n', 'init'],
	[2, PASS, 'exit'],
	[0, '12fail\n', 'control-read'],
	[0, '123fail\n', 'control-write'],
	[0, '12345fail\n', 'write'],
	[0, '123456fail\n', 'service'],
	[0, '1234567fail\n', 'child'],
] as const)('classifies exit %s and reply %j as %s', async (code, reply, expected) => {
	const { run, child, started } = setup();
	const result = run();
	await started;
	child.stdout.write(reply);
	child.emit('close', code);
	const report = await result;
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({ probe: expected, ...RECOVERED });
});

it('distinguishes a synchronous launch failure from a child that needs stopping', async () => {
	const { run } = setup();
	host.spawn.mockImplementationOnce(() => {
		throw new Error('private');
	});
	expect(await run()).toMatchObject({
		outcome: 'fail',
		steps: { probe: 'launch', closure: 'not run', cleanup: 'pass' },
	});
});

it('fails on a listener shutdown error even after a successful probe', async () => {
	const { run, child, started, server } = setup();
	const result = run();
	await started;
	server.close.mockImplementationOnce(() => {
		queueMicrotask(() => server.emit('error', new Error('private')));
	});
	child.stdout.write(PASS);
	child.emit('close', 0);
	const report = await result;
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({ probe: 'listener', ...RECOVERED });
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
	child.stdout.write(PASS);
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
	child.stdout.write('123456');
	controller.abort();
	await vi.advanceTimersByTimeAsync(2_100);
	expect(await result).toMatchObject({
		outcome: 'fail',
		steps: { probe: 'cancelled', reached: 'service', closure: 'fail', cleanup: 'not run' },
	});
	expect(existsSync(tree.root)).toBe(true);
});
