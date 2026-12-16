import assert from 'node:assert/strict';
import { isUtf8 } from 'node:buffer';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { environment } from './environment.ts';

const OUTPUT_BYTES = 128 * 1024;
const MAX_CHILDREN = 3;
const SHUTDOWN_MS = 2_000;
const STARTUP_MS = 5_000;
const SCENARIO_MS = 10_000;
export const OVERALL_MS = 20_000;
// Registry verification needs ancestor metadata. Deny writes and subprocess creation in each leaf.
const LEAF_FLAGS = ['--permission', '--allow-fs-read=*'];

type Issue = 'launch' | 'timeout' | 'cancelled' | 'overflow' | 'protocol' | 'exit' | 'closure';

/** One bounded, newline-framed exchange at a time. No child text reaches the report. */
class Session {
	readonly #child: ChildProcessWithoutNullStreams;
	readonly #closed = Promise.withResolvers<void>();
	readonly #buffer = Buffer.alloc(OUTPUT_BYTES);
	readonly #signal: AbortSignal;
	readonly #scenario = setTimeout(() => this.stop('timeout'), SCENARIO_MS);
	#deadline: NodeJS.Timeout;
	#pending: PromiseWithResolvers<string> | undefined;
	#issue: Issue | undefined;
	#offset = 0;
	#remaining = OUTPUT_BYTES;
	#ending = false;
	#done = false;

	constructor(child: ChildProcessWithoutNullStreams, signal: AbortSignal, startup: number) {
		this.#child = child;
		this.#signal = signal;
		this.#deadline = setTimeout(() => this.stop('timeout'), startup);
		signal.addEventListener('abort', this.#cancel, { once: true });
		child.once('error', () => this.stop('launch'));
		child.once('close', (code) => this.#close(code));
		for (const stream of [child.stdin, child.stdout, child.stderr]) {
			stream.on('error', () => this.stop('exit'));
		}
		child.stdout.on('data', (chunk: Buffer) => this.#receive(chunk));
		child.stderr.on('data', (chunk: Buffer) => {
			this.stop(chunk.length > this.#remaining ? 'overflow' : 'exit');
		});
		if (signal.aborted) this.stop();
	}

	#cancel = () => this.stop('cancelled');

	#receive(chunk: Buffer) {
		if (this.#issue) return;
		this.#remaining -= chunk.length;
		if (this.#remaining < 0) return this.stop('overflow');
		const newline = chunk.indexOf(10);
		if (!this.#pending || (newline !== -1 && newline !== chunk.length - 1))
			return this.stop('protocol');
		this.#offset += chunk.copy(this.#buffer, this.#offset);
		if (newline === -1) return;
		const line = this.#buffer.subarray(0, this.#offset - 1);
		if (!isUtf8(line)) return this.stop('protocol');
		clearTimeout(this.#deadline);
		this.#pending.resolve(line.toString());
		this.#pending = undefined;
		this.#offset = 0;
	}

	request(input?: string) {
		if (this.#issue || this.#done || this.#pending || this.#ending)
			throw new Error(this.#issue ?? 'protocol');
		this.#pending = Promise.withResolvers<string>();
		if (input) this.#child.stdin.write(input);
		return this.#pending.promise;
	}

	#close(code: number | null) {
		if (this.#done) return;
		this.#done = true;
		clearTimeout(this.#deadline);
		clearTimeout(this.#scenario);
		this.#signal.removeEventListener('abort', this.#cancel);
		if (code !== 0 || this.#pending || !this.#ending) this.#issue ??= 'exit';
		this.#pending?.reject(new Error(this.#issue));
		this.#closed.resolve();
	}

	stop(issue: Issue = 'cancelled') {
		if (this.#done || this.#issue) return;
		this.#issue = issue;
		clearTimeout(this.#deadline);
		this.#deadline = setTimeout(() => {
			this.#issue = 'closure';
			this.#child.stdin.destroy();
			this.#child.stdout.destroy();
			this.#child.stderr.destroy();
			this.#child.unref();
			this.#close(null);
		}, SHUTDOWN_MS);
		this.#child.kill('SIGKILL');
	}

	async finish() {
		if (!this.#done && !this.#issue) {
			this.#ending = true;
			clearTimeout(this.#deadline);
			this.#deadline = setTimeout(() => this.stop('timeout'), SHUTDOWN_MS);
			this.#child.stdin.end();
		}
		await this.#closed.promise;
		if (this.#issue) throw new Error(this.#issue);
	}

	async confirmClosure() {
		await this.#closed.promise;
		return this.#issue !== 'closure';
	}
}

export type Channel = Pick<Session, 'request' | 'finish'>;

/** Limit total launches, not just concurrent children. Only supervise non-forking leaves. */
export function superviseLeaves<T>(
	signal: AbortSignal,
	limit: 2 | typeof MAX_CHILDREN,
	launch: (input: T) => ChildProcessWithoutNullStreams,
) {
	const children: Session[] = [];
	let stopped = false;
	function start(input: T, startup = STARTUP_MS): Channel {
		signal.throwIfAborted();
		assert(!stopped && children.length < limit);
		assert(Number.isSafeInteger(startup) && startup > 0 && startup <= STARTUP_MS);
		const session = new Session(launch(input), signal, startup);
		children.push(session);
		return session;
	}
	async function close() {
		stopped = true;
		for (const child of children) child.stop();
		const exits = await Promise.all(children.map((child) => child.confirmClosure()));
		assert(exits.every(Boolean));
	}
	return { start, close };
}

/** The synthetic host and servers use Node permissions, never the native sandbox launch. */
export function supervisor(env: ReturnType<typeof environment>, signal: AbortSignal) {
	return superviseLeaves(signal, MAX_CHILDREN, (args: string[]) =>
		spawn(process.execPath, [...LEAF_FLAGS, ...args], {
			cwd: env.HOME,
			env,
			stdio: 'pipe',
		}),
	);
}

export type Supervisor = ReturnType<typeof supervisor>;
