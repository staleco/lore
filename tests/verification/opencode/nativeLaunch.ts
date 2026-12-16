import assert from 'node:assert/strict';
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { environment, type PrivateTree } from './environment.ts';

const MAX_SOURCE_BYTES = 16 * 1024;
// Only the silent JavaScript check may succeed with a nonzero exit.
export const JAVASCRIPT_EXIT = 42;
const PRESERVE_MAIN = '--preserve-symlinks-main';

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

// libuv can open "/" as a placeholder descriptor. Never grant a subtree or retry automatically.
const PROFILES = {
	baseline: PROFILE,
	'root-read': `${PROFILE}\n(allow file-read-data (literal "/"))`,
};

// Separate opt-in only. A service may accept on one loopback port, never initiate connections.
export function serviceProfile(port: number) {
	assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
	return `${PROFILES['root-read']}
(allow network-bind network-inbound (local tcp "localhost:${port}"))
(allow process-fork)
(allow file-read* (subpath (param "ATLAS")) (subpath (param "MERIDIAN")))
(allow file-write-create file-write-unlink (literal (param "CONTROL")))`;
}

export type Launch =
	{ profile: 'baseline' } | { profile: 'root-read'; entrypoint?: 'preserve-symlinks-main' };

/** Select only reviewed combinations. Never forward caller-supplied arguments to Node. */
export function requestedLaunch(args: string[]): Launch | undefined {
	if (args[0] !== '--native-preflight') return;
	if (args.length === 1) return { profile: 'baseline' };
	if (args[1] !== '--root-read-experiment') return;
	if (args.length === 2) return { profile: 'root-read' };
	if (args.length === 3 && args[2] === PRESERVE_MAIN)
		return { profile: 'root-read', entrypoint: 'preserve-symlinks-main' };
}

/** Copy one bounded, regular source file from the trusted checkout, never the checkout tree. */
export function probeSource(name: 'sandbox.ts' | 'serviceProbe.ts') {
	const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
	const fd = openSync(new URL(name, import.meta.url), flags);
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

/** Only staged mains can skip Node's path walk. The parent rechecks the tree before each launch. */
export function prepare(tree: PrivateTree, port: number, launch: Launch) {
	const env = environment(tree);
	const node = realpathSync.native(process.execPath);
	const source = 'const value: string = "ts\\n"; process.stdout.write(value);\n';
	const entry = tree.file(env.HOME, 'startup.mts', source);
	const script = tree.file(env.HOME, 'probe.mts', probeSource('sandbox.ts'));
	const control = tree.file(env.HOME, 'control', 'inside');
	tree.file(tree.root, 'opencode.json', '{}');
	const params = ['-D', `NODE=${node}`, '-D', `HOME=${env.HOME}`, '-D', `CONTROL=${control}`];
	const main = launch.profile === 'root-read' && launch.entrypoint ? [PRESERVE_MAIN] : [];
	const checks = [
		['version', '--version'],
		['javascript', '-e', `process.exitCode = ${JAVASCRIPT_EXIT}`],
		['descriptor', '-e', 'require("node:fs").writeSync(1, "fd\\n")'],
		['stdout', '-e', 'process.stdout.write("js\\n")'],
		['typescript', ...main, entry],
		['isolation', ...main, script, String(port)],
	] as const;
	return { env, args: [...params, '-p', PROFILES[launch.profile], node], checks };
}
