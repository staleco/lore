import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { type Child, FLAGS, os, PID, setup } from './boundaryHost.ts';

const EARLY = ['--native-boundary', '--early-crash-experiment'];
const RECOVERED = { closure: 'pass', controls: 'pass', cleanup: 'pass' };

it('refuses non-exact consent, overrides and ineligible hosts before setup', async () => {
	const { run } = setup();
	for (const args of [[], FLAGS.slice(0, 1), [...FLAGS, '--live'], [...FLAGS, '/private']]) {
		expect((await run(args)).outcome).toBe('refused');
	}
	for (const key of ['BUN_OPTIONS', 'NODE_OPTIONS', 'HTTPS_PROXY']) {
		expect((await run(FLAGS, { [key]: 'private' })).outcome).toBe('refused');
	}
	os.eligible.mockReturnValueOnce(false);
	expect((await run()).outcome).toBe('refused');
	os.available.mockReturnValueOnce(false);
	expect((await run(EARLY)).outcome).toBe('refused');
	expect((await run([...FLAGS, '--early-crash-experiment'])).outcome).toBe('refused');
	expect(os.createServer).not.toHaveBeenCalled();
	expect(os.spawn).not.toHaveBeenCalled();
});

it('proves both shutdown paths and uses only the generated endpoints and Node launches', async () => {
	const { run, children, signals, root } = setup();
	expect(await run()).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: { trial: 'loss', phase: 'shutdown', ...RECOVERED },
	});
	expect(children).toHaveLength(2);
	expect(os.observe).not.toHaveBeenCalled();
	expect(children[0]?.kill).not.toHaveBeenCalled();
	expect(children[1]?.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	expect(signals.mock.calls).toEqual(Array(6).fill([-PID, 0]));
	for (const [i, call] of os.spawn.mock.calls.entries()) {
		const [file, args, options] = call as [string, string[], { env: Record<string, string> }];
		const port = Number(args.at(-2));
		const profile = args[args.indexOf('-p') + 1];
		expect(file).toBe('/usr/bin/sandbox-exec');
		expect(profile).toContain('(deny default)');
		expect(profile).toContain(`(local tcp "localhost:${port}")`);
		expect(profile).not.toContain('network-outbound');
		expect(profile).not.toContain(root());
		expect(args.slice(-5)).toEqual([
			'--preserve-symlinks-main',
			join(root(), 'home/service.mts'),
			'host',
			String(port),
			'4096',
		]);
		expect(options.env.HOME).toBe(join(root(), 'home'));
		expect(os.createConnection.mock.calls[i]?.[0]).toMatchObject({ host: '127.0.0.1', port });
	}
	expect(existsSync(root())).toBe(false);
});

it('verifies an unreported worker before killing the host and checks its group after', async () => {
	const { children, signals, root, run } = setup();
	const observed = Promise.withResolvers<void>();
	const worker = Promise.withResolvers<number>();
	os.observe.mockImplementationOnce(() => {
		observed.resolve();
		return worker.promise;
	});
	const pending = run(EARLY);
	await observed.promise;
	expect(children).toHaveLength(1);
	expect(children[0]?.kill).not.toHaveBeenCalled();
	expect(os.observe.mock.calls[0]?.[0]).toBe(children[0]);
	expect(signals).not.toHaveBeenCalled();
	worker.resolve(PID);
	expect(await pending).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: { trial: 'early-loss', phase: 'shutdown', ...RECOVERED },
	});
	expect(children[0]?.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	expect(signals.mock.calls).toEqual([
		[-PID, 0],
		[-PID, 0],
	]);
	expect(existsSync(root())).toBe(false);
});

const INTERRUPT = ['missing', 'crash', 'cancel'] as const;
it.each(INTERRUPT)('preserves fixtures on %s during observation', async (reason) => {
	const { children, cancel, root, run } = setup();
	os.observe.mockImplementationOnce((child: Child, signal: AbortSignal) => {
		if (reason === 'cancel') cancel.abort();
		if (reason === 'crash') child.emit('close');
		if (reason !== 'missing') signal.throwIfAborted();
		throw new Error('private');
	});
	const report = await run(EARLY);
	expect(report).toMatchObject({
		outcome: 'fail',
		steps: {
			phase: 'observation',
			closure: 'fail',
			cleanup: 'not run',
			recovery: { host: 'closed', group: 'unidentified', deadline: 'none' },
		},
	});
	expect(children[0]?.kill).toHaveBeenCalledTimes(reason === 'crash' ? 0 : 1);
	expect(existsSync(root())).toBe(true);
	expect(JSON.stringify(report)).not.toContain('private');
});

it.each([8_000, 20_000])('rejects late group disappearance at %i ms', async (ms) => {
	const { root, run } = setup();
	const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
	os.observe.mockImplementationOnce((child: Child) => {
		child.once('close', () => clock.mockReturnValue(ms));
		return PID;
	});
	const report = await run(EARLY);
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({
		phase: 'shutdown',
		closure: 'fail',
		cleanup: 'not run',
		recovery: { host: 'closed', group: 'gone', deadline: 'early-window' },
	});
	expect(report.steps.overall).toBe(ms === 20_000 ? 'timeout' : undefined);
	expect(existsSync(root())).toBe(true);
});

it.each(['exit-only', 'unconfirmed'])('distinguishes host closure timeout: %s', async (host) => {
	const { root, run, signals } = setup();
	const stopping = Promise.withResolvers<void>();
	os.observe.mockImplementationOnce((child: Child) => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		child.kill.mockImplementationOnce((signal) => {
			if (host === 'exit-only') child.signalCode = signal;
			stopping.resolve();
			return true;
		});
		return PID;
	});
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const pending = run(EARLY);
	await stopping.promise;
	await vi.advanceTimersByTimeAsync(2_100);
	const report = await pending;
	expect(report.outcome).toBe('fail');
	expect(report.steps.recovery).toEqual({ host, group: 'not checked', deadline: 'host' });
	expect(signals).toHaveBeenCalledTimes(1);
	expect(existsSync(root())).toBe(true);
});

it('accepts a worker group that disappears on a later check within the deadline', async () => {
	const { run, root, signals } = setup();
	signals.mockReturnValueOnce(true).mockReturnValueOnce(true);
	const report = await run(EARLY);
	expect(report.outcome).toBe('pass');
	expect(report.steps).toMatchObject(RECOVERED);
	expect(report.steps.recovery).toBeUndefined();
	expect(existsSync(root())).toBe(false);
});

it.each([
	['present', 'group', ''],
	['gone', 'group', 'ESRCH'],
	['denied', 'none', 'EPERM'],
	['check-error', 'none', 'private'],
])('distinguishes group state after host closure: %s', async (group, deadline, code) => {
	const { root, run, signals } = setup();
	const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
	signals.mockReturnValueOnce(true).mockImplementationOnce(() => {
		if (deadline === 'group') clock.mockReturnValue(2_000);
		if (code) throw Object.assign(new Error('private'), { code });
		return true;
	});
	const report = await run(EARLY);
	expect(report.outcome).toBe('fail');
	expect(report.steps.recovery).toEqual({ host: 'closed', group, deadline });
	expect(report.steps.cleanup).toBe('not run');
	expect(JSON.stringify(report)).not.toContain('private');
	expect(existsSync(root())).toBe(true);
});

it.each([
	'endpoint',
	'stderr',
	'overflow',
	'cancel',
	'late',
	'wrong-proof',
	'extra',
	'control',
] as const)('fails privately on %s and stops before the second trial', async (scenario) => {
	const { run, root } = setup(scenario);
	const report = await run();
	expect(report).toMatchObject({ outcome: 'fail', steps: RECOVERED });
	if (scenario === 'control') expect(report.steps.issue).toBe('unix');
	expect(JSON.stringify(report)).not.toContain('private');
	expect(os.spawn).toHaveBeenCalledTimes(1);
	if (scenario !== 'wrong-proof') expect(os.createConnection).not.toHaveBeenCalled();
	expect(existsSync(root())).toBe(false);
});

it.each(['unknown-child', 'changed', 'reported', 'decoy', 'replaced'] as const)(
	'preserves uncertain state on %s',
	async (scenario) => {
		const { run, root } = setup(scenario);
		const report = await run(scenario === 'reported' ? EARLY : FLAGS);
		expect(report.outcome).toBe('fail');
		expect(report.steps.cleanup).toBe('not run');
		if (scenario === 'reported' || scenario === 'unknown-child') {
			expect(report.steps.closure).toBe('fail');
			expect(os.observe).not.toHaveBeenCalled();
		}
		if (scenario === 'replaced') expect(os.createConnection).not.toHaveBeenCalled();
		expect(existsSync(root())).toBe(true);
	},
);
