import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { arch, platform } from 'node:os';
import { inspect } from '../../../src/registry/location.ts';
import { PrivateTree } from './environment.ts';
import { stderrIssue } from './nativeDiagnostics.ts';
import { JAVASCRIPT_EXIT, type Launch, prepare, requestedLaunch } from './nativeLaunch.ts';
import { STAGES } from './sandbox.ts';

export const SANDBOX = '/usr/bin/sandbox-exec';
const OVERALL_MS = 10_000;
const SHUTDOWN_MS = 2_000;
const MAX_REPLY_BYTES = 16;
const MAX_PREFIX_BYTES = 512;
const OVERRIDE = /^(OPENCODE(?:_|$)|NODE_OPTIONS$|NODE_PATH$|DYLD_)/i;
const ORDER = STAGES.map((_, index) => index + 1).join('');
const EXPECTED = {
	version: `${process.version}\n`,
	javascript: '',
	descriptor: 'fd\n',
	stdout: 'js\n',
	typescript: 'ts\n',
	isolation: `${ORDER}pass\n`,
};
const CONNECTION = Symbol('unexpected connection');
const LISTENER = Symbol('listener failure');

export function eligible(env: NodeJS.ProcessEnv) {
	if (platform() !== 'darwin' || arch() !== 'x64' || !process.geteuid?.()) return false;
	if (Object.keys(env).some((key) => OVERRIDE.test(key))) return false;
	const binary = inspect(SANDBOX);
	if (!binary?.isFile() || binary.uid !== 0n || (binary.mode & 0o022n) !== 0n) return false;
	return (binary.mode & 0o001n) !== 0n;
}

function interruption(signal: AbortSignal) {
	const reason: unknown = signal.reason;
	if (reason === CONNECTION) return 'service';
	if (reason === LISTENER) return 'listener';
	if (reason instanceof DOMException && reason.name === 'TimeoutError') return 'timeout';
	return 'cancelled';
}

type Stage = (typeof STAGES)[number];
type Stop = ReturnType<typeof interruption> | 'launch' | 'stream' | 'overflow' | 'stderr';
type Probe =
	Stage | Stop | ReturnType<typeof stderrIssue> | 'exit' | 'terminated' | 'empty' | 'invalid';
type Status = 'not run' | 'pass' | 'fail';
type Run = { signal: AbortSignal; deadline: number; launch: Launch };
interface Steps {
	phase: keyof typeof EXPECTED | 'not run';
	probe: Probe | 'not run' | 'pass';
	reached: Stage | 'none';
	closure: Status;
	cleanup: Status;
}

/** Only the isolation probe emits progress markers. Startup replies must match exactly. */
function verdict(steps: Steps, reply: string, code?: number | null): Steps['probe'] {
	if (steps.phase === 'isolation') {
		let count = 0;
		while (count < ORDER.length && reply[count] === ORDER[count]) count++;
		const stage = STAGES[count - 1];
		steps.reached = stage ?? 'none';
		const token = reply.slice(count);
		if (stage && token === 'fail\n' && code === (stage === 'init' ? 2 : 0)) return stage;
		if (!token && code === 0) return 'empty';
	}
	if (code === undefined) return steps.probe;
	if (code === null) return 'terminated';
	if (steps.phase === 'not run') return 'invalid';
	if (code !== (steps.phase === 'javascript' ? JAVASCRIPT_EXIT : 0)) return 'exit';
	if (!reply && EXPECTED[steps.phase]) return 'empty';
	return reply === EXPECTED[steps.phase] ? 'pass' : 'invalid';
}

function capture(child: ChildProcessWithoutNullStreams, stop: (issue: Stop) => void) {
	const bytes = Buffer.alloc(MAX_REPLY_BYTES);
	const diagnostic = Buffer.alloc(MAX_PREFIX_BYTES);
	let length = 0;
	let captured = 0;
	child.on('error', () => stop('launch'));
	for (const pipe of [child.stdin, child.stdout, child.stderr])
		pipe.on('error', () => stop('stream'));
	child.stderr.on('data', (chunk: Buffer) => {
		captured += chunk.copy(diagnostic, captured);
		stop('stderr');
	});
	child.stdout.on('data', (chunk: Buffer) => {
		const copied = chunk.copy(bytes, length);
		length += copied;
		if (copied !== chunk.length) stop('overflow');
	});
	return (steps: Steps, code?: number | null) => {
		const reply = bytes.toString('utf8', 0, length);
		steps.probe = verdict(steps, reply, code);
		if (steps.probe === 'stderr') steps.probe = stderrIssue(diagnostic.subarray(0, captured));
		diagnostic.fill(0);
	};
}

/** Preserve the first failure even if killing the child causes a stream error or signal exit. */
function observe(child: ChildProcessWithoutNullStreams, signal: AbortSignal, steps: Steps) {
	const closed = Promise.withResolvers<boolean>();
	const abort = () => stop(interruption(signal));
	let finished = false;
	let timer: NodeJS.Timeout | undefined;
	const report = capture(child, stop);
	function stop(issue: Stop) {
		if (timer || finished) return;
		steps.probe = issue;
		timer = setTimeout(() => {
			child.off('close', finish);
			signal.removeEventListener('abort', abort);
			child.stdin.destroy();
			child.stdout.destroy();
			child.stderr.destroy();
			child.unref();
			report(steps);
			closed.resolve(false);
		}, SHUTDOWN_MS);
		child.kill('SIGKILL');
	}
	function finish(code: number | null) {
		finished = true;
		clearTimeout(timer);
		signal.removeEventListener('abort', abort);
		steps.closure = 'pass';
		report(steps, timer ? undefined : code);
		closed.resolve(steps.probe === 'pass');
	}
	child.once('close', finish);
	signal.addEventListener('abort', abort, { once: true });
	if (signal.aborted) abort();
	child.stdin.end();
	return closed.promise;
}

async function closeListener(server: Server, signal: AbortSignal, steps: Steps) {
	const timeout = AbortSignal.timeout(SHUTDOWN_MS);
	try {
		const closed = once(server, 'close', { signal: timeout });
		server.close();
		server.unref();
		await closed;
	} catch {
		if (steps.probe === 'pass') steps.probe = timeout.aborted ? 'timeout' : 'listener';
	}
	if (signal.aborted && (steps.probe === 'pass' || steps.phase === 'not run'))
		steps.probe = interruption(signal);
}

/** Revalidate the shared fixtures and the original deadline before every launch. */
async function runChecks(tree: PrivateTree, port: number, steps: Steps, run: Run) {
	const { env, args, checks } = prepare(tree, port, run.launch);
	for (const [phase, ...command] of checks) {
		steps.probe = 'not run';
		tree.check();
		if (run.signal.aborted || performance.now() >= run.deadline) {
			steps.probe = run.signal.aborted ? interruption(run.signal) : 'timeout';
			return;
		}
		steps.phase = phase;
		steps.probe = 'launch';
		steps.closure = 'not run';
		const child = spawn(SANDBOX, [...args, ...command], { cwd: env.HOME, env, stdio: 'pipe' });
		steps.closure = 'fail';
		if (!(await observe(child, run.signal, steps))) return;
	}
}

/** The parent owns the only target. A connection from any source invalidates this exercise. */
async function exercise(tree: PrivateTree, steps: Steps, run: Run) {
	const failure = new AbortController();
	const signal = AbortSignal.any([failure.signal, run.signal]);
	const server = createServer((socket) => {
		socket.destroy();
		failure.abort(CONNECTION);
	});
	server.on('error', () => failure.abort(LISTENER));
	try {
		steps.probe = 'listener';
		server.listen({ host: '127.0.0.1', port: 0, exclusive: true });
		await once(server, 'listening', { signal });
		const address = server.address();
		assert(address && typeof address !== 'string' && address.address === '127.0.0.1');
		steps.probe = 'not run';
		await runChecks(tree, address.port, steps, { ...run, signal });
	} finally {
		await closeListener(server, signal, steps);
	}
}

/** This preflight has no client target or installation capability, even after a successful run. */
export async function preflight(args: string[], env: NodeJS.ProcessEnv, cancellation: AbortSignal) {
	const steps: Steps = {
		phase: 'not run',
		probe: 'not run',
		reached: 'none',
		closure: 'not run',
		cleanup: 'not run',
	};
	const launch = requestedLaunch(args);
	const label = launch?.profile === 'root-read' ? launch : {};
	const base = { mode: 'native-preflight', live: 'blocked', ...label, steps } as const;
	try {
		if (!launch || cancellation.aborted || !eligible(env)) return { ...base, outcome: 'refused' };
		const signal = AbortSignal.any([cancellation, AbortSignal.timeout(OVERALL_MS)]);
		const deadline = performance.now() + OVERALL_MS;
		const tree = new PrivateTree();
		try {
			await exercise(tree, steps, { signal, deadline, launch });
		} finally {
			if (steps.closure !== 'fail') {
				steps.cleanup = 'fail';
				tree.remove();
				steps.cleanup = 'pass';
			}
		}
		if (steps.phase === 'isolation' && steps.probe === 'pass' && steps.closure === 'pass') {
			if (signal.aborted) steps.probe = interruption(signal);
			else if (performance.now() >= deadline) steps.probe = 'timeout';
			else return { ...base, outcome: 'pass' };
		}
	} catch {
		// Do not report raw errors, paths or child output.
	}
	return { ...base, outcome: 'fail' };
}

if (import.meta.main) {
	const controller = new AbortController();
	const interrupt = () => controller.abort();
	process.on('SIGINT', interrupt);
	process.on('SIGTERM', interrupt);
	try {
		const result = await preflight(process.argv.slice(2), process.env, controller.signal);
		process.stdout.write(`${JSON.stringify(result)}\n`);
		process.exitCode = result.outcome === 'pass' ? 0 : result.outcome === 'refused' ? 2 : 1;
	} finally {
		process.off('SIGINT', interrupt);
		process.off('SIGTERM', interrupt);
	}
}
