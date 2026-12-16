import assert from 'node:assert/strict';
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { CHECKOUT_CWD, type CheckoutTrial } from './checkoutProbe.ts';
import { checkoutProfile, mcpProfiles } from './checkoutProfile.ts';
import { environment, type PrivateTree } from './environment.ts';
import type { Fixtures, Target } from './fixtures.ts';
import { STORAGE } from './storageProbe.ts';

const MAX_SOURCE_BYTES = 16 * 1024;
const MAX_CHECKOUT_BYTES = 32 * 1024;
// Only the silent JavaScript check may succeed with a nonzero exit.
export const JAVASCRIPT_EXIT = 42;
const PRESERVE_MAIN = '--preserve-symlinks-main';

// Fixed policy for a single Node leaf. Paths are sandbox parameters, never profile source.
const RUNTIME = `(version 1)
(deny default)
(allow process-exec (literal (param "NODE")))
(allow sysctl-read)
(allow file-read* file-map-executable
  (literal (param "NODE")) (subpath "/usr/lib") (subpath "/System/Library"))`;
const BASE = `${RUNTIME}
(allow file-read* (subpath (param "HOME")) (literal "/dev/random") (literal "/dev/urandom"))`;
const NULL_DEVICE = '(allow file-read* file-write-data (literal "/dev/null"))';
const PROFILE = `${BASE}
(allow file-write-data (literal (param "CONTROL")))
${NULL_DEVICE}`;
const PROJECT_READ = '(allow file-read* (subpath (param "ATLAS")) (subpath (param "MERIDIAN")))';

// libuv can open "/" as a placeholder descriptor. Never grant a subtree or retry automatically.
const ROOT_READ = '(allow file-read-data (literal "/"))';
const PROFILES = {
	baseline: PROFILE,
	'root-read': `${PROFILE}\n${ROOT_READ}`,
};

// Separate opt-in only. A service may accept on one loopback port, never initiate connections.
export function serviceProfile(port: number) {
	assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
	return `${PROFILES['root-read']}
(allow network-bind network-inbound (local tcp "localhost:${port}"))
(allow process-fork)
${PROJECT_READ}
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
export function probeSource(
	name: 'sandbox.ts' | 'serviceProbe.ts' | 'storageProbe.ts' | 'checkoutProbe.ts',
) {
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

function readOnlyArgs(
	{ args, rules, node }: { args: string[]; rules: string; node: string },
	command: string[],
) {
	const profile = `${RUNTIME}
${NULL_DEVICE}
${ROOT_READ}
(allow file-read* (literal "/dev/random") (literal "/dev/urandom"))
${rules}`;
	args.push('-p', profile, node, ...command);
	assert(Buffer.byteLength(args.join('\0')) + 1 <= MAX_CHECKOUT_BYTES);
	return args;
}

/** Unlike the service and storage experiments, this leaf cannot read the home or project trees. */
export function prepareCheckout(data: Fixtures, trial: CheckoutTrial = 'checkout') {
	const { tree, env } = data;
	tree.file(tree.root, 'opencode.json', '{}');
	const script = tree.file(env.HOME, 'checkout.mts', probeSource('checkoutProbe.ts'));
	const cwd = trial === 'checkout-cwd' ? tree.directory(env.HOME, CHECKOUT_CWD) : env.HOME;
	const profile = checkoutProfile(data, trial);
	const command = [PRESERVE_MAIN, script, profile.root];
	if (trial === 'checkout-cwd') command.push(trial);
	const args = readOnlyArgs(profile, command);
	return { args, cwd, verify: profile.verify };
}

/** Construct both commands before spawning. No adapter output, Node flags or staged main. */
export function prepareMcp(data: Fixtures) {
	const cwd = data.tree.directory(data.env.HOME, CHECKOUT_CWD);
	const { profile, verify } = mcpProfiles(data);
	const args = new Map<Target, string[]>();
	for (const target of [data.atlas, data.meridian]) {
		const command = [MCP_ENTRYPOINT, '--workspace', target.workspace, '--read-only'];
		args.set(target, readOnlyArgs(profile(target), command));
	}
	return { args, cwd, verify };
}

/** Only the supervisor creates directories. Grant neither subtree writes nor unlink or fork. */
export function prepareStorage({ tree, env, atlas, meridian }: Fixtures) {
	const data = tree.directory(env.XDG_DATA_HOME, 'opencode');
	tree.directory(data, 'log');
	for (const root of [env.XDG_CACHE_HOME, env.XDG_STATE_HOME, env.TMPDIR]) {
		tree.directory(root, 'opencode');
	}
	tree.file(tree.root, 'opencode.json', '{}');
	const script = tree.file(env.HOME, 'storage.mts', probeSource('storageProbe.ts'));
	const node = realpathSync.native(process.execPath);
	const params = { NODE: node, HOME: env.HOME, ATLAS: atlas.checkout, MERIDIAN: meridian.checkout };
	const args = Object.entries(params).flatMap(([key, value]) => ['-D', `${key}=${value}`]);
	const rules = STORAGE.map(([name], index) => {
		args.push('-D', `FILE${index}=${join(env.HOME, name)}`);
		return `(literal (param "FILE${index}"))`;
	});
	const profile = `${BASE}
${NULL_DEVICE}
${ROOT_READ}
${PROJECT_READ}
(allow file-write-create file-write-data ${rules.join(' ')})`;
	return [...args, '-p', profile, node, PRESERVE_MAIN, script];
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
