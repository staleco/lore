import { EventEmitter } from 'node:events';
import { rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Duplex, PassThrough } from 'node:stream';
import { onTestFinished, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { boundary } from './boundary.ts';
import { PrivateTree } from './environment.ts';
import type * as Observer from './processObserver.ts';

// No sandbox, sockets, process signals or client executable in these tests.
const os = vi.hoisted(() => ({
	spawn: vi.fn<(file: string, args: string[], options: unknown) => unknown>(),
	createServer: vi.fn(),
	createConnection: vi.fn<(options: { host: string; port: number }) => Duplex>(),
	eligible: vi.fn(() => true),
	available: vi.fn(() => true),
	observe: vi.fn(),
	uid: vi.fn<() => string | undefined>(() => '501'),
	lsof: vi.fn<(args: string[], options: unknown) => unknown>(),
	send: vi.fn(),
}));
export { os };
vi.mock('node:child_process', () => ({ spawn: os.spawn }));
vi.mock('node:net', () => ({
	createServer: os.createServer,
	createConnection: os.createConnection,
}));
vi.mock('./native.ts', () => ({ eligible: os.eligible, SANDBOX: '/usr/bin/sandbox-exec' }));
vi.mock('./processObserver.ts', async (original) => ({
	...(await original<typeof Observer>()),
	observerAvailable: os.available,
	observeWorker: os.observe,
	observerUid: os.uid,
}));
vi.mock('../../../src/registry/location.ts', async (original) => {
	const api = await original<typeof Location>();
	return {
		...api,
		inspect(path: string) {
			const file = api.inspect(path);
			if (file && path.endsWith('/s')) file.isSocket = () => true;
			return file;
		},
	};
});

export const FLAGS = ['--native-boundary', '--private-server-experiment'];
export const PID = 9876543;
export const HOST_PID = process.pid + 101;
export const LOCAL_PORT = 41122;
type Scenario =
	| 'ok'
	| 'endpoint'
	| 'stderr'
	| 'overflow'
	| 'control'
	| 'cancel'
	| 'late'
	| 'decoy'
	| 'unknown-child'
	| 'reported'
	| 'wrong-proof'
	| 'extra'
	| 'replaced'
	| 'changed';

function listener(accept: () => void) {
	let path: string | undefined;
	const server = Object.assign(new EventEmitter(), {
		listening: false,
		listen(target: unknown) {
			if (typeof target === 'string') {
				path = target;
				writeFileSync(path, '', { mode: 0o600, flag: 'wx' });
			}
			server.listening = true;
			queueMicrotask(() => server.emit('listening'));
		},
		address: () => ({ address: '127.0.0.1', port: 4096 }),
		close() {
			if (path) unlinkSync(path);
			server.listening = false;
			queueMicrotask(() => server.emit('close'));
		},
		unref: vi.fn(),
	});
	server.on('connection', accept);
	return server;
}

function fakeHost(loss: boolean) {
	const child = Object.assign(new EventEmitter(), {
		pid: HOST_PID,
		killed: false,
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		exitCode: null as number | null,
		signalCode: null as string | null,
		unref: vi.fn(),
		kill: vi.fn((signal: string) => {
			child.signalCode = signal;
			queueMicrotask(() => child.emit('close'));
			return true;
		}),
	});
	child.stdin.once('finish', () => {
		child.exitCode = loss ? 1 : 0;
		child.emit('close');
	});
	return child;
}

function peer(tokens: Buffer, scenario: Scenario, port: number) {
	const socket = new Duplex({
		read() {},
		write(chunk: Buffer, _encoding, done) {
			os.send();
			const valid = chunk.equals(tokens.subarray(0, 16)) && scenario !== 'wrong-proof';
			this.push(valid ? tokens.subarray(16) : Buffer.from('private'));
			this.push(null);
			done();
		},
	});
	queueMicrotask(() => socket.emit('connect'));
	return Object.assign(socket, {
		readyState: 'open',
		localAddress: '127.0.0.1',
		localPort: LOCAL_PORT,
		remoteAddress: '127.0.0.1',
		remotePort: port,
		remoteFamily: 'IPv4',
		bytesRead: 0,
		bytesWritten: 0,
	});
}

export type Child = ReturnType<typeof fakeHost>;

function announce(child: Child, scenario: Scenario, port: number, root: string) {
	if (scenario === 'control') return child.stdout.write('!unix\n');
	if (scenario === 'stderr') return child.stderr.write('private');
	if (scenario === 'overflow') return child.stdout.write('x'.repeat(161));
	if (scenario === 'replaced') writeFileSync(join(root, 'home/service.mts'), 'private');
	const url = scenario === 'endpoint' ? 'http://private:50000' : `http://127.0.0.1:${port}`;
	child.stdout.write('{"url":');
	child.stdout.write(`"${url}"}\n`);
}

function reply(child: Child, scenario: Scenario, cancel: AbortController, root: string) {
	child.stdout.write(`${PID}\n`);
	if (scenario === 'cancel') return cancel.abort();
	if (scenario === 'decoy') {
		const control = os.createServer.mock.results[0]?.value as EventEmitter;
		control.emit('connection', { destroy: vi.fn() });
		return;
	}
	if (scenario === 'changed') writeFileSync(join(root, 'unexpected'), 'private');
	child.stdout.write(scenario === 'extra' ? 'pass\nprivate' : 'pass\n');
	if (scenario === 'late') child.stderr.write('private');
}

function dispatch(scenario: Scenario, state: { cancel: AbortController; group: boolean }) {
	return (child: Child, args: string[], root: string) => {
		const port = Number(args.at(-2));
		child.once('close', () => {
			state.group = false;
		});
		child.stdin.once('data', (tokens: Buffer) => {
			const copy = Buffer.from(tokens);
			if (scenario === 'unknown-child') return state.cancel.abort();
			state.group = true;
			os.createConnection.mockImplementationOnce(() => peer(copy, scenario, port));
			if (args.at(-3) === 'early-host' && scenario !== 'reported') {
				queueMicrotask(() => child.stdout.write('spawned\n'));
			} else queueMicrotask(() => reply(child, scenario, state.cancel, root));
		});
		queueMicrotask(() => announce(child, scenario, port, root));
	};
}

/** Drive the supervisor against a disposable tree and simulated host and worker groups. */
export function setup(scenario: Scenario = 'ok') {
	const cancel = new AbortController();
	const state = { cancel, group: false };
	const start = dispatch(scenario, state);
	const children: Child[] = [];
	const checks = vi.spyOn(PrivateTree.prototype, 'check');
	let root = '';
	const signals = vi.spyOn(process, 'kill').mockImplementation(() => {
		if (!state.group) throw Object.assign(new Error('private'), { code: 'ESRCH' });
		return true;
	});
	os.createServer.mockReset().mockImplementation(listener);
	os.createConnection.mockReset();
	os.observe.mockReset().mockResolvedValue(PID);
	os.send.mockReset();
	os.lsof.mockReset();
	os.uid.mockReset();
	os.spawn.mockReset().mockImplementation((file: string, args: string[], options: unknown) => {
		if (file === '/usr/sbin/lsof') return os.lsof(args, options);
		const tree = checks.mock.contexts.at(-1);
		if (!(tree instanceof PrivateTree)) throw new Error('Missing disposable home.');
		root = tree.root;
		const child = fakeHost(children.length === 1);
		children.push(child);
		start(child, args, root);
		return child;
	});
	onTestFinished(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});
	const run = (args = FLAGS, env = {}) => boundary(args, env, cancel.signal);
	return { children, signals, cancel, root: () => root, run };
}
