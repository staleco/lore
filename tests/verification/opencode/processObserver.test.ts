import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { observerAvailable, observeWorker } from './processObserver.ts';

// Synthetic process snapshots only. Never inspect the running workstation's processes.
const os = vi.hoisted(() => ({ spawn: vi.fn(), inspect: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: os.spawn }));
vi.mock('../../../src/registry/location.ts', () => ({ inspect: os.inspect }));

const HOST = process.pid + 101;
const WORKER = HOST + 1;
const ROW = `${WORKER}\n`;
const BINARY = { isFile: () => true, uid: 0n, mode: 0o755n };

beforeEach(() => {
	vi.spyOn(process, 'getuid').mockReturnValue(501);
	vi.spyOn(process, 'geteuid').mockReturnValue(501);
	os.inspect.mockReset().mockReturnValue(BINARY);
	os.spawn.mockReset();
});

function helper() {
	return Object.assign(new EventEmitter(), {
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => true),
		unref: vi.fn(),
	});
}

function snapshot(output: string, code = 0) {
	os.spawn.mockImplementationOnce(() => {
		const child = helper();
		queueMicrotask(() => {
			child.stdout.write(output.slice(0, 1));
			child.stdout.write(output.slice(1));
			child.emit('close', code, null);
		});
		return child;
	});
}

function setup() {
	const cancel = new AbortController();
	const host = { pid: HOST, exitCode: null, signalCode: null, killed: false };
	return { host, cancel, run: () => observeWorker(host, cancel.signal) };
}

it('checks one direct child, confirms group leadership and ownership, then rechecks membership', async () => {
	const { run } = setup();
	for (let i = 0; i < 3; i++) snapshot(ROW);
	expect(await run()).toBe(WORKER);
	const filter = ['-P', String(HOST)];
	const options = { cwd: '/', env: { LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] };
	const leader = [...filter, '-g', String(WORKER), '-U', '501', '-u', '501'];
	expect(os.spawn.mock.calls).toEqual([
		['/usr/bin/pgrep', filter, options],
		['/usr/bin/pgrep', leader, options],
		['/usr/bin/pgrep', filter, options],
	]);
});

it('refuses unsafe helpers, elevated callers and stale host handles before querying', async () => {
	for (const replacement of [
		undefined,
		{ ...BINARY, uid: 501n },
		{ ...BINARY, mode: 0o775n },
		{ ...BINARY, mode: 0o4755n },
		{ ...BINARY, isFile: () => false },
	]) {
		os.inspect.mockReturnValueOnce(replacement);
		expect(observerAvailable()).toBe(false);
	}
	vi.spyOn(process, 'geteuid').mockReturnValueOnce(0);
	expect(observerAvailable()).toBe(false);
	const { host, run } = setup();
	host.killed = true;
	await expect(run()).rejects.toThrow();
	expect(os.spawn).not.toHaveBeenCalled();
});

const INVALID = [
	'',
	'private',
	'0\n',
	'1\n',
	`${HOST}\n`,
	`${process.pid}\n`,
	`0${ROW}`,
	ROW + ROW,
];
it.each(INVALID)(
	'rejects malformed or ambiguous output %# before using it as a group',
	async (value) => {
		snapshot(value);
		await expect(setup().run()).rejects.toThrow();
		expect(os.spawn).toHaveBeenCalledTimes(1);
	},
);

it.each([1, 2, 3])('rejects a missing or failed group lookup with exit %i', async (code) => {
	snapshot(ROW);
	snapshot('', code);
	await expect(setup().run()).rejects.toThrow();
	expect(os.spawn).toHaveBeenCalledTimes(2);
});

it('rejects a replacement or second child even after a successful group lookup', async () => {
	for (const last of ['27\n', `${ROW}27\n`]) {
		snapshot(ROW);
		snapshot(ROW);
		snapshot(last);
		await expect(setup().run()).rejects.toThrow();
	}
});

it('discards a result if the host dies before confirmation', async () => {
	const { host, run } = setup();
	snapshot(ROW);
	const pending = run();
	host.killed = true;
	await expect(pending).rejects.toThrow();
	expect(os.spawn).toHaveBeenCalledTimes(1);
});

const INTERRUPTS = ['cancel', 'stderr', 'error', 'overflow'];
it.each(INTERRUPTS)('stops only the owned helper on %s', async (reason) => {
	const { cancel, run } = setup();
	const child = helper();
	os.spawn.mockReturnValueOnce(child);
	const pending = run();
	if (reason === 'cancel') cancel.abort();
	if (reason === 'stderr') child.stderr.write('private');
	if (reason === 'error') child.emit('error', new Error('private'));
	if (reason === 'overflow') child.stdout.write('9'.repeat(33));
	expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	child.emit('close', 0, null);
	await expect(pending).rejects.toThrow('Worker observation failed.');
	expect(os.spawn).toHaveBeenCalledTimes(1);
});

it('bounds recovery when a helper never closes', async () => {
	vi.useFakeTimers();
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const child = helper();
	os.spawn.mockReturnValueOnce(child);
	const failed = expect(setup().run()).rejects.toThrow('Observer closure unconfirmed.');
	await vi.advanceTimersByTimeAsync(1_300);
	await failed;
	expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	expect(child.unref).toHaveBeenCalledOnce();
	expect(child.stdout.destroyed && child.stderr.destroyed).toBe(true);
});
