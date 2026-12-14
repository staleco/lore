import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { arch, platform } from 'node:os';
import { inspect } from '../../../src/registry/location.ts';
import { environment, PrivateTree } from './environment.ts';

const SANDBOX = '/usr/bin/sandbox-exec';
const OVERALL_MS = 10_000;
const SHUTDOWN_MS = 2_000;
const MAX_SOURCE_BYTES = 16 * 1024;
const MAX_REPLY_BYTES = 16;
const OVERRIDE = /^(OPENCODE(?:_|$)|NODE_OPTIONS$|NODE_PATH$|DYLD_)/i;
const RESULTS = ['control', 'read', 'write', 'service', 'child', 'pass'] as const;

// Fixed policy for a single Node leaf. Paths are sandbox parameters, never profile source.
const PROFILE = `(version 1)
(deny default)
(allow process-exec (literal (param "NODE")))
(allow sysctl-read)
(allow file-read* file-map-executable
  (literal (param "NODE")) (subpath "/usr/lib") (subpath "/System/Library"))
(allow file-read* (subpath (param "HOME")) (literal "/dev/random") (literal "/dev/urandom"))
(allow file-write-data (literal (param "CONTROL")))
(allow file-read* file-write-data (literal "/dev/null"))`;

function eligible(args: string[], env: NodeJS.ProcessEnv) {
	if (args.length !== 1 || args[0] !== '--native-preflight') return false;
	if (platform() !== 'darwin' || arch() !== 'x64' || !process.geteuid?.()) return false;
	if (Object.keys(env).some((key) => OVERRIDE.test(key))) return false;
	const binary = inspect(SANDBOX);
	if (!binary?.isFile() || binary.uid !== 0n || (binary.mode & 0o022n) !== 0n) return false;
	return (binary.mode & 0o001n) !== 0n;
}

/** Copy one bounded, regular source file from the trusted checkout, never the checkout tree. */
function probeSource() {
	const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
	const fd = openSync(new URL('./sandbox.ts', import.meta.url), flags);
	try {
		const stats = fstatSync(fd);
		assert(stats.isFile() && stats.size > 0 && stats.size <= MAX_SOURCE_BYTES);
		const bytes = Buffer.alloc(stats.size + 1);
		assert.equal(readSync(fd, bytes), stats.size);
		return bytes.subarray(0, stats.size);
	} finally {
		closeSync(fd);
	}
}

function prepare(tree: PrivateTree) {
	const env = environment(tree);
	const node = realpathSync.native(process.execPath);
	const script = tree.file(env.HOME, 'probe.mts', probeSource());
	const control = tree.file(env.HOME, 'control', 'inside');
	tree.file(tree.root, 'opencode.json', '{}');
	const args = [
		'-D',
		`NODE=${node}`,
		'-D',
		`HOME=${env.HOME}`,
		'-D',
		`CONTROL=${control}`,
		'-p',
		PROFILE,
		node,
		script,
	];
	return { env, args };
}

type Probe = (typeof RESULTS)[number] | 'not run' | 'failed';
type Status = 'not run' | 'pass' | 'fail';
interface Steps {
	probe: Probe;
	closure: Status;
	cleanup: Status;
}

/** Keep the tree if termination cannot be confirmed. A kill request is not proof of closure. */
function observe(child: ChildProcessWithoutNullStreams, signal: AbortSignal, steps: Steps) {
	const closed = Promise.withResolvers<void>();
	const bytes = Buffer.alloc(MAX_REPLY_BYTES);
	let length = 0;
	let timer: NodeJS.Timeout | undefined;
	function stop() {
		if (timer || steps.closure === 'pass') return;
		timer = setTimeout(() => {
			child.off('close', finish);
			signal.removeEventListener('abort', stop);
			child.stdin.destroy();
			child.stdout.destroy();
			child.stderr.destroy();
			child.unref();
			closed.resolve();
		}, SHUTDOWN_MS);
		child.kill('SIGKILL');
	}
	function finish(code: number | null) {
		clearTimeout(timer);
		signal.removeEventListener('abort', stop);
		steps.closure = 'pass';
		if (!timer && !signal.aborted && code === 0) {
			const reply = bytes.toString('utf8', 0, length);
			steps.probe = RESULTS.find((result) => `${result}\n` === reply) ?? 'failed';
		}
		closed.resolve();
	}
	child.once('close', finish);
	child.on('error', stop);
	for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.on('error', stop);
	child.stderr.on('data', stop);
	child.stdout.on('data', (chunk: Buffer) => {
		if (length + chunk.length > bytes.length) return stop();
		length += chunk.copy(bytes, length);
	});
	signal.addEventListener('abort', stop, { once: true });
	if (signal.aborted) stop();
	child.stdin.end();
	return closed.promise;
}

/** The parent owns the only target. A connection from any source invalidates this exercise. */
async function exercise(tree: PrivateTree, cancellation: AbortSignal, steps: Steps) {
	const { env, args } = prepare(tree);
	const failure = new AbortController();
	const signal = AbortSignal.any([failure.signal, cancellation]);
	const server = createServer((socket) => {
		socket.destroy();
		failure.abort();
	});
	server.on('error', () => failure.abort());
	try {
		server.listen({ host: '127.0.0.1', port: 0, exclusive: true });
		await once(server, 'listening', { signal });
		const address = server.address();
		assert(address && typeof address !== 'string' && address.address === '127.0.0.1');
		tree.check();
		signal.throwIfAborted();
		steps.probe = 'failed';
		const child = spawn(SANDBOX, [...args, String(address.port)], {
			cwd: env.HOME,
			env,
			stdio: 'pipe',
		});
		steps.closure = 'fail';
		await observe(child, signal, steps);
	} finally {
		const closed = once(server, 'close', { signal: AbortSignal.timeout(SHUTDOWN_MS) });
		server.close();
		server.unref();
		await closed;
	}
	signal.throwIfAborted();
}

/** This preflight has no client target or installation capability, even after a successful run. */
export async function preflight(args: string[], env: NodeJS.ProcessEnv, cancellation: AbortSignal) {
	const steps: Steps = { probe: 'not run', closure: 'not run', cleanup: 'not run' };
	const base = { mode: 'native-preflight', live: 'blocked', steps } as const;
	try {
		if (cancellation.aborted || !eligible(args, env)) return { ...base, outcome: 'refused' };
		const signal = AbortSignal.any([cancellation, AbortSignal.timeout(OVERALL_MS)]);
		const deadline = performance.now() + OVERALL_MS;
		const tree = new PrivateTree();
		try {
			await exercise(tree, signal, steps);
		} finally {
			if (steps.closure !== 'fail') {
				steps.cleanup = 'fail';
				tree.remove();
				steps.cleanup = 'pass';
			}
		}
		const timely = !signal.aborted && performance.now() < deadline;
		if (timely && steps.probe === 'pass' && steps.closure === 'pass')
			return { ...base, outcome: 'pass' };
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
