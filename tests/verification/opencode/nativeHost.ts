import { EventEmitter } from 'node:events';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, vi } from 'vitest';
import type * as Location from '../../../src/registry/location.ts';
import { PrivateTree } from './environment.ts';
import { preflight } from './native.ts';

// Never run the native command or open a listener, including on an eligible Mac.
const host = vi.hoisted(() => ({
	platform: vi.fn(() => 'darwin'),
	arch: vi.fn(() => 'x64'),
	binary: vi.fn(() => ({ isFile: () => true, uid: 0n, mode: 0o755n })),
	spawn: vi.fn<(file: string, args: string[], options: unknown) => unknown>(),
	createServer: vi.fn(),
}));
export { host };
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

export const OPT_IN = ['--native-preflight'];
const STARTUP = [
	[`${process.version}\n`, 0],
	['', 42],
	['fd\n', 0],
	['js\n', 0],
	['ts\n', 0],
] as const;

function mockChild() {
	const child = Object.assign(new EventEmitter(), {
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => queueMicrotask(() => child.emit('close', null))),
		unref: vi.fn(),
	});
	return child;
}

function mockServer() {
	const server = Object.assign(new EventEmitter(), {
		listen: vi.fn(() => queueMicrotask(() => server.emit('listening'))),
		address: () => ({ address: '127.0.0.1', port: 50123 }),
		close: vi.fn(() => queueMicrotask(() => server.emit('close'))),
		unref: vi.fn(),
	});
	host.createServer
		.mockReset()
		.mockImplementation((accept: () => void) => server.on('connection', accept));
	return server;
}

/** Complete only the preceding launches. The test drives the next child through its streams. */
export function setup(prior: number = STARTUP.length) {
	const controller = new AbortController();
	const server = mockServer();
	const child = mockChild();
	const checks = vi.spyOn(PrivateTree.prototype, 'check');
	const started = Promise.withResolvers<PrivateTree>();
	const replies = STARTUP.slice(0, prior);
	host.spawn.mockReset().mockImplementation(() => {
		const tree = checks.mock.contexts.at(-1);
		if (!(tree instanceof PrivateTree)) throw new Error('No verified test tree.');
		const response = replies.shift();
		if (response) {
			const [reply, code] = response;
			const startup = mockChild();
			queueMicrotask(() => {
				if (reply) startup.stdout.write(reply);
				startup.emit('close', code);
			});
			return startup;
		}
		if (host.spawn.mock.calls.length > prior + 1) throw new Error('Unexpected launch.');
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

/** Check every launch against the same private home and deny-by-default profile. */
export function expectRestrictedLaunches(home: string, mainFlags: string[] = []) {
	const args = host.spawn.mock.calls[0]?.[1];
	const profile = args?.[args.indexOf('-p') + 1];
	if (!profile) throw new Error('Missing sandbox profile.');
	expect(profile).toContain('(deny default)');
	const options = {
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
	};
	const entry = join(home, 'startup.mts');
	expect(readFileSync(entry, 'utf8')).toContain(': string');
	const commands = [
		['--version'],
		['-e', 'process.exitCode = 42'],
		['-e', 'require("node:fs").writeSync(1, "fd\\n")'],
		['-e', 'process.stdout.write("js\\n")'],
		[...mainFlags, entry],
		[...mainFlags, join(home, 'probe.mts'), '50123'],
	];
	const node = realpathSync.native(process.execPath);
	const control = join(home, 'control');
	const params = ['-D', `NODE=${node}`, '-D', `HOME=${home}`, '-D', `CONTROL=${control}`];
	const prefix = [...params, '-p', profile, node];
	expect(host.spawn.mock.calls).toEqual(
		commands.map((command) => ['/usr/bin/sandbox-exec', [...prefix, ...command], options]),
	);
	return profile;
}
