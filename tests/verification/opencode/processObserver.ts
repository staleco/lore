import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { inspect } from '../../../src/registry/location.ts';

const PGREP = '/usr/bin/pgrep';
const QUERY_MS = 750;
const CLOSE_MS = 500;
const OUTPUT_BYTES = 32;
type Host = Pick<ChildProcess, 'pid' | 'exitCode' | 'signalCode' | 'killed'>;

function observerUid() {
	const binary = inspect(PGREP);
	const uid = process.getuid?.();
	if (
		uid !== undefined &&
		uid > 0 &&
		uid === process.geteuid?.() &&
		binary?.isFile() === true &&
		binary.uid === 0n &&
		(binary.mode & 0o6022n) === 0n &&
		(binary.mode & 0o001n) !== 0n
	)
		return String(uid);
}

export function observerAvailable() {
	return observerUid() !== undefined;
}

function start(args: string[]) {
	return spawn(PGREP, args, {
		cwd: '/',
		env: { LC_ALL: 'C' },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

function collect(child: ReturnType<typeof start>, stop: () => void) {
	const buffer = Buffer.alloc(OUTPUT_BYTES);
	let length = 0;
	child.on('error', stop);
	child.stderr.on('error', stop);
	child.stdout.on('error', stop);
	child.stderr.on('data', stop);
	child.stdout.on('data', (chunk: Buffer) => {
		if (length + chunk.length > buffer.length) return stop();
		length += chunk.copy(buffer, length);
	});
	return () => buffer.subarray(0, length);
}

/** Never select by command name or arguments. Only the supervisor runs this fixed system tool. */
function query(args: string[], signal: AbortSignal) {
	signal.throwIfAborted();
	const deadline = performance.now() + QUERY_MS;
	const result = Promise.withResolvers<Buffer>();
	const child = start(args);
	let stopping = false;
	let timer = setTimeout(stop, QUERY_MS);
	function stop() {
		if (stopping) return;
		stopping = true;
		clearTimeout(timer);
		child.stdout.destroy();
		child.stderr.destroy();
		timer = setTimeout(() => {
			child.unref();
			signal.removeEventListener('abort', stop);
			result.reject(new Error('Observer closure unconfirmed.'));
		}, CLOSE_MS);
		child.kill('SIGKILL');
	}
	const output = collect(child, stop);
	child.once('close', (code, exitSignal) => {
		clearTimeout(timer);
		signal.removeEventListener('abort', stop);
		if (stopping || code !== 0 || exitSignal || performance.now() >= deadline) {
			result.reject(new Error('Worker observation failed.'));
		} else result.resolve(output());
	});
	signal.addEventListener('abort', stop, { once: true });
	return result.promise;
}

function livePid(host: Host, signal: AbortSignal) {
	signal.throwIfAborted();
	const pid = host.pid;
	assert(pid && Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid);
	assert(host.exitCode === null && host.signalCode === null && !host.killed);
	return pid;
}

/** Only for a trusted host that starts exactly one detached worker and never replaces it. */
export async function observeWorker(host: Host, signal: AbortSignal) {
	const uid = observerUid();
	assert(uid);
	const parent = livePid(host, signal);
	const children = ['-P', String(parent)];
	const first = await query(children, signal);
	const text = first.toString('latin1');
	assert(/^[1-9]\d{0,8}\n$/.test(text));
	const pid = Number(text);
	assert(pid > 1 && pid !== process.pid && pid !== parent);

	// Require the same direct child to lead its own group under the supervisor's account.
	assert(livePid(host, signal) === parent);
	const leader = await query([...children, '-g', String(pid), '-U', uid, '-u', uid], signal);
	assert(first.equals(leader));
	assert(livePid(host, signal) === parent);
	assert(first.equals(await query(children, signal)));
	assert(livePid(host, signal) === parent);
	return pid;
}
