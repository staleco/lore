import assert from 'node:assert/strict';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { hasCode } from '../../../src/registry/errors.ts';
import { connectOwned, type ListenerEvidence } from './listenerObserver.ts';
import { stderrIssue } from './nativeDiagnostics.ts';
import { observeWorker } from './processObserver.ts';
import { checkEndpoint } from './serverIdentity.ts';

const SHUTDOWN_MS = 2_000;
const OUTPUT_LIMIT = 160;
const TOKEN_BYTES = 16;
// Finish the early trial before the staged worker's eight-second watchdog could explain its exit.
const EARLY_WINDOW_MS = 6_000;
const CHECKS = ['projects', 'settings', 'storage', 'tcp', 'unix', 'listen'] as const;
type HostClosure = 'closed' | 'exit-only' | 'unconfirmed';
type GroupState = 'present' | 'gone' | 'denied' | 'check-error';
type Recovery = {
	host: HostClosure;
	group: GroupState | 'unidentified' | 'not checked';
	deadline: 'host' | 'group' | 'early-window' | 'none';
};
export type Trial = 'normal' | 'loss' | 'early-loss' | 'ownership';
export type ServiceSteps = ListenerEvidence & {
	phase: 'setup' | 'startup' | 'worker' | 'exchange' | 'observation' | 'shutdown';
	closure: 'not run' | 'fail' | 'pass';
	recovery?: Recovery;
	issue?: (typeof CHECKS)[number] | ReturnType<typeof stderrIssue>;
};

/** The only process signal addressed by number is a non-mutating existence check. */
function groupState(pid: number): GroupState {
	try {
		process.kill(-pid, 0);
		return 'present';
	} catch (error) {
		if (hasCode(error, 'ESRCH')) return 'gone';
		if (hasCode(error, 'EPERM') || hasCode(error, 'EACCES')) return 'denied';
		return 'check-error';
	}
}

/** A late ESRCH is useful evidence, but cannot turn a missed deadline into a pass. */
async function confirmGone(
	pid: number | undefined,
	until: number,
	early: number,
): Promise<Recovery | undefined> {
	const limit = Math.min(until, early);
	for (;;) {
		const group = pid === undefined ? 'unidentified' : groupState(pid);
		if (performance.now() >= limit) {
			return { host: 'closed', group, deadline: early <= until ? 'early-window' : 'group' };
		}
		if (group === 'gone') return;
		if (group !== 'present') return { host: 'closed', group, deadline: 'none' };
		await delay(20);
	}
}

/** A service must prove possession of the second token without receiving it over TCP. */
async function exchange(
	connection: { child: Host; target: Target; steps: ServiceSteps },
	tokens: Buffer,
	signal: AbortSignal,
) {
	signal.throwIfAborted();
	const { child, target, steps } = connection;
	const { port, trial } = target;
	const socket =
		trial === 'ownership'
			? await connectOwned(child, port, signal, steps)
			: createConnection({ host: '127.0.0.1', port, signal });
	let length = 0;
	try {
		signal.throwIfAborted();
		socket.end(tokens.subarray(0, TOKEN_BYTES));
		for await (const chunk of socket) {
			assert(Buffer.isBuffer(chunk) && length + chunk.length <= TOKEN_BYTES);
			const offset = TOKEN_BYTES + length;
			assert(chunk.equals(tokens.subarray(offset, offset + chunk.length)));
			length += chunk.length;
		}
		assert.equal(length, TOKEN_BYTES);
	} finally {
		socket.destroy();
	}
}

type Host = ChildProcessWithoutNullStreams;
type Target = { port: number; trial: Trial; check: () => void };

function boundedLines(line: (value: Buffer) => void, steps: ServiceSteps) {
	const buffer = Buffer.alloc(OUTPUT_LIMIT);
	let length = 0;
	let start = 0;
	return (chunk: Buffer) => {
		assert(steps.phase === 'startup' || steps.phase === 'worker');
		assert(length + chunk.length <= buffer.length);
		length += chunk.copy(buffer, length);
		for (let end = buffer.indexOf(10, start); end !== -1; end = buffer.indexOf(10, start)) {
			line(buffer.subarray(start, end));
			start = end + 1;
		}
		if (steps.phase !== 'worker' && steps.phase !== 'startup') assert(start === length);
	};
}

function workerEvidence(child: Host, early: boolean) {
	let pid: number | undefined;
	let deadline = Infinity;
	return {
		release() {
			if (early) deadline = performance.now() + EARLY_WINDOW_MS;
		},
		accept(value: Buffer) {
			if (early) {
				assert(value.equals(Buffer.from('spawned')));
			} else if (!pid) {
				const text = value.toString();
				assert(/^[1-9]\d{0,8}$/.test(text));
				const id = Number(text);
				assert(id > 1 && id !== process.pid && id !== child.pid && groupState(id) === 'present');
				pid = id;
				return false;
			} else assert(value.equals(Buffer.from('pass')));
			return true;
		},
		async verify(signal: AbortSignal) {
			const id = early ? await observeWorker(child, signal) : pid;
			signal.throwIfAborted();
			assert(id && groupState(id) === 'present' && performance.now() < deadline);
			pid = id;
		},
		confirm: (until: number) => confirmGone(pid, until, deadline),
	};
}

/** Only release the fork lease after a single canonical readiness line and a fresh tree check. */
function handshake(child: Host, target: Target, steps: ServiceSteps, tokens: Buffer) {
	const ready = Promise.withResolvers<void>();
	const worker = workerEvidence(child, target.trial === 'early-loss');
	let released = false;
	function line(value: Buffer) {
		const text = value.toString();
		const failed = CHECKS.find((check) => text === `!${check}`);
		if (failed) {
			steps.issue = failed;
			throw new Error('Isolation control failed.');
		}
		if (!released) {
			checkEndpoint(value, target.port);
			target.check();
			steps.phase = 'worker';
			released = true;
			worker.release();
			child.stdin.write(tokens);
		} else {
			assert(steps.phase === 'worker');
			if (!worker.accept(value)) return;
			steps.phase = 'exchange';
			ready.resolve();
		}
	}
	return {
		ready,
		receive: boundedLines(line, steps),
		async confirm(host: HostClosure, deadline: number): Promise<Recovery | undefined> {
			if (host !== 'closed') return { host, group: 'not checked', deadline: 'host' };
			if (released) return worker.confirm(deadline);
		},
		worker,
	};
}

/** Wait for pipe closure as well as exit. A silent worker has no inherited output pipes. */
function observe(child: Host, stop: AbortController, steps: ServiceSteps) {
	const closed = Promise.withResolvers<HostClosure>();
	let closing = false;
	let timer: NodeJS.Timeout | undefined;
	let finished = false;
	const fail = () => stop.abort();
	function kill() {
		if (finished || timer) return;
		timer = setTimeout(() => {
			const exited = child.exitCode !== null || child.signalCode !== null;
			closed.resolve(exited ? 'exit-only' : 'unconfirmed');
			child.stdin.destroy();
			child.stdout.destroy();
			child.stderr.destroy();
			child.unref();
		}, SHUTDOWN_MS);
		if (!child.kill('SIGKILL')) fail();
	}
	child.once('close', () => {
		finished = true;
		clearTimeout(timer);
		closed.resolve('closed');
		if (!closing) fail();
	});
	child.on('error', fail);
	for (const stream of [child.stdin, child.stdout, child.stderr]) stream.on('error', fail);
	child.stderr.on('data', (chunk: Buffer) => {
		if (!stop.signal.aborted) steps.issue ??= stderrIssue(chunk.subarray(0, 512));
		fail();
	});
	return {
		kill,
		closed: closed.promise,
		close(loss: boolean) {
			closing = true;
			if (loss) kill();
			else child.stdin.end();
		},
	};
}

function monitorHost(child: Host, steps: ServiceSteps, signal: AbortSignal) {
	const failure = new AbortController();
	const monitor = observe(child, failure, steps);
	const run = AbortSignal.any([signal, failure.signal]);
	function watch(session: ReturnType<typeof handshake>) {
		const interrupt = () => {
			session.ready.resolve();
			monitor.kill();
		};
		child.stdout.on('data', (chunk: Buffer) => {
			if (run.aborted) return;
			try {
				session.receive(chunk);
			} catch {
				failure.abort();
			}
		});
		run.addEventListener('abort', interrupt, { once: true });
		if (run.aborted) interrupt();
		return () => run.removeEventListener('abort', interrupt);
	}
	return { ...monitor, run, watch };
}

export async function superviseService(
	launch: () => Host,
	target: Target,
	steps: ServiceSteps,
	signal: AbortSignal,
) {
	const tokens = randomBytes(2 * TOKEN_BYTES);
	const child = launch();
	steps.closure = 'fail';
	steps.phase = 'startup';
	const monitor = monitorHost(child, steps, signal);
	const session = handshake(child, target, steps, tokens);
	const unwatch = monitor.watch(session);
	try {
		await session.ready.promise;
		monitor.run.throwIfAborted();
		await exchange({ child, target, steps }, tokens, monitor.run);
		monitor.run.throwIfAborted();
		if (target.trial === 'early-loss') steps.phase = 'observation';
		await session.worker.verify(monitor.run);
		monitor.run.throwIfAborted();
		steps.phase = 'shutdown';
		const loss = target.trial === 'loss' || target.trial === 'early-loss';
		monitor.close(loss);
		await monitor.closed;
		monitor.run.throwIfAborted();
		assert(loss ? child.signalCode === 'SIGKILL' : child.exitCode === 0);
	} finally {
		unwatch();
		tokens.fill(0);
		monitor.kill();
		const deadline = performance.now() + SHUTDOWN_MS;
		const recovery = await session.confirm(await monitor.closed, deadline);
		if (recovery) steps.recovery = recovery;
		else if (steps.ownership !== 'helper-unconfirmed') steps.closure = 'pass';
	}
	assert(steps.closure === 'pass');
}
