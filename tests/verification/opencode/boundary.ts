import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { realpathSync, type BigIntStats } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { inspect, owned, sameFile } from '../../../src/registry/location.ts';
import {
	CHECKOUT_ERRORS,
	CHECKOUT_OPERATIONS,
	CHECKOUT_STAGES,
	type CheckoutTrial,
} from './checkoutProbe.ts';
import { PrivateTree } from './environment.ts';
import { fixtures, type Fixtures } from './fixtures.ts';
import { listenerAvailable } from './listenerObserver.ts';
import { mcpTrial, type McpStage } from './mcpTrial.ts';
import { eligible, SANDBOX } from './native.ts';
import { prepareCheckout, prepareStorage, probeSource, serviceProfile } from './nativeLaunch.ts';
import { boundedOutput, observerAvailable } from './processObserver.ts';
import { superviseService, type ServiceSteps, type Trial } from './serviceSession.ts';
import { verifyStorage } from './storageInventory.ts';
import { OVERALL_MS } from './supervisor.ts';

const CLOSE_MS = 2_000;
const LEAF_MS = 8_000;
const LEAF_BYTES = 64;
const HOST = '127.0.0.1';
type Status = 'not run' | 'pass' | 'fail';
type Standalone = 'storage' | CheckoutTrial | 'mcp';
type Trials = Trial[] | Standalone;
interface Steps extends ServiceSteps {
	trial: Trial | Standalone | 'not run';
	mcp?: McpStage;
	inventory?: Status;
	checkout?: (typeof CHECKOUT_STAGES)[number] | 'sources' | 'launch' | 'invalid' | 'pass';
	checkoutError?: (typeof CHECKOUT_ERRORS)[number];
	operation?: (typeof CHECKOUT_OPERATIONS)[number];
	controls: Status;
	cleanup: Status;
	overall?: 'timeout';
}

function authorizedTrials(args: string[], env: NodeJS.ProcessEnv): Trials | undefined {
	if (args.length !== 2 || args[0] !== '--native-boundary') return;
	if (Object.keys(env).some((key) => /^(BUN_|NODE_|.*_PROXY$)/i.test(key)) || !eligible(env))
		return;
	if (args[1] === '--private-server-experiment') return ['normal', 'loss'];
	if (args[1] === '--early-crash-experiment' && observerAvailable()) return ['early-loss'];
	if (args[1] === '--listener-ownership-experiment' && listenerAvailable()) return ['ownership'];
	if (args[1] === '--private-storage-experiment') return 'storage';
	if (args[1] === '--checkout-access-experiment') return 'checkout';
	if (args[1] === '--checkout-cwd-experiment') return 'checkout-cwd';
	if (args[1] === '--mcp-sessions-experiment') return 'mcp';
}

function decoyServer(failure: AbortController) {
	const server = createServer((socket) => {
		socket.destroy();
		failure.abort();
	});
	server.on('error', () => failure.abort());
	return server;
}

function controls(tree: PrivateTree, failure: AbortController) {
	const path = join(tree.root, 's');
	assert(Buffer.byteLength(path) < 104);
	assert(!inspect(path));
	const tcp = decoyServer(failure);
	const unix = decoyServer(failure);
	let original: BigIntStats | undefined;
	function check() {
		assert(tcp.listening && unix.listening);
		const stats = inspect(path);
		assert(stats);
		assert(stats.isSocket() && owned(stats) && stats.nlink === 1n);
		assert(original && sameFile(original, stats) && original.birthtimeNs === stats.birthtimeNs);
		tree.check([path]);
	}
	async function listen(signal: AbortSignal) {
		tcp.listen({ host: HOST, port: 0, exclusive: true });
		await once(tcp, 'listening', { signal });
		const address = tcp.address();
		assert(address && typeof address !== 'string' && address.address === HOST);
		unix.listen(path);
		await once(unix, 'listening', { signal });
		original = inspect(path);
		check();
		return address.port;
	}
	return { check, listen, tcp, unix };
}

async function close(server: Server, check?: () => void) {
	server.unref();
	if (!server.listening) return;
	// libuv unlinks a named socket when closing. Do not request that on a replaced path.
	check?.();
	const closed = once(server, 'close', { signal: AbortSignal.timeout(CLOSE_MS) });
	server.close();
	await closed;
}

type Service = { port: number; trial: Trial; decoy: number };

function launch(data: Fixtures, script: string, { port, trial, decoy }: Service) {
	const { env, atlas, meridian } = data;
	const node = realpathSync.native(process.execPath);
	const slot = join(env.XDG_DATA_HOME, 'slot');
	const parameters = {
		NODE: node,
		HOME: env.HOME,
		CONTROL: slot,
		ATLAS: atlas.checkout,
		MERIDIAN: meridian.checkout,
	};
	const args = Object.entries(parameters).flatMap(([name, value]) => ['-D', `${name}=${value}`]);
	args.push('-p', serviceProfile(port), node, '--preserve-symlinks-main', script);
	args.push(trial === 'early-loss' ? 'early-host' : 'host', String(port), String(decoy));
	return spawn(SANDBOX, args, { cwd: env.HOME, env, stdio: 'pipe' });
}

async function exercise(
	tree: PrivateTree,
	steps: Steps,
	cancellation: AbortSignal,
	trials: Trial[],
) {
	const failure = new AbortController();
	const signal = AbortSignal.any([cancellation, failure.signal]);
	const data = fixtures(tree);
	const script = tree.file(data.env.HOME, 'service.mts', probeSource('serviceProbe.ts'));
	tree.file(tree.root, 'opencode.json', '{}');
	tree.check();
	const guard = controls(tree, failure);
	steps.controls = 'fail';
	try {
		const decoy = await guard.listen(signal);
		for (const trial of trials) {
			steps.trial = trial;
			steps.phase = 'setup';
			steps.closure = 'not run';
			const port = randomInt(49152, 65536);
			assert(port !== decoy);
			guard.check();
			signal.throwIfAborted();
			const start = () => launch(data, script, { port, trial, decoy });
			const target = { port, trial, check: guard.check };
			await superviseService(start, target, steps, signal);
			guard.check();
		}
	} finally {
		const results = await Promise.allSettled([close(guard.unix, guard.check), close(guard.tcp)]);
		assert(results.every((result) => result.status === 'fulfilled'));
		steps.controls = failure.signal.aborted ? 'fail' : 'pass';
	}
	signal.throwIfAborted();
}

async function leaf(
	data: Fixtures,
	{ args, cwd }: { args: string[]; cwd: string },
	steps: Steps,
	signal: AbortSignal,
) {
	const { tree, env } = data;
	tree.check();
	const start = () => {
		steps.phase = 'startup';
		const child = spawn(SANDBOX, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
		steps.closure = 'fail';
		steps.controls = 'fail';
		return child;
	};
	const reply = await boundedOutput(start, signal, {
		bytes: LEAF_BYTES,
		timeout: LEAF_MS,
		close: CLOSE_MS,
		closed: () => {
			steps.closure = 'pass';
		},
	});
	steps.phase = 'shutdown';
	return reply;
}

/** Verify the entire frame before copying any label into the supervisor's report. */
function checkoutFailure(reply: Buffer, steps: Steps) {
	const [name, code, syscall] = reply.toString('latin1').slice(1, -1).split(':');
	const stage = CHECKOUT_STAGES.find((label) => label === name);
	const category = CHECKOUT_ERRORS.find((label) => label === code);
	const operation = CHECKOUT_OPERATIONS.find((label) => label === syscall);
	steps.checkout = 'invalid';
	if (!stage || !category || !operation) return;
	if (!reply.equals(Buffer.from(`!${stage}:${category}:${operation}\n`))) return;
	steps.checkout = stage;
	steps.checkoutError = category;
	steps.operation = operation;
}

async function checkout(
	tree: PrivateTree,
	trial: CheckoutTrial,
	steps: Steps,
	signal: AbortSignal,
) {
	steps.checkout = 'sources';
	const data = fixtures(tree);
	const launch = prepareCheckout(data, trial);
	launch.verify();
	steps.checkout = 'launch';
	const reply = await leaf(data, launch, steps, signal);
	if (!reply.equals(Buffer.from('pass\n'))) {
		checkoutFailure(reply, steps);
		throw new Error('Checkout access check failed.');
	}
	steps.checkout = 'sources';
	launch.verify();
	tree.check();
	steps.checkout = 'pass';
	steps.controls = 'pass';
}

async function storage(tree: PrivateTree, steps: Steps, signal: AbortSignal) {
	steps.inventory = 'not run';
	const data = fixtures(tree);
	const launch = { args: prepareStorage(data), cwd: data.env.HOME };
	const receipt = await leaf(data, launch, steps, signal);
	assert(receipt.length === LEAF_BYTES && /^[a-f0-9]+$/.test(receipt.toString('latin1')));
	steps.controls = 'pass';
	steps.inventory = 'fail';
	const remove = verifyStorage(data, receipt);
	steps.inventory = 'pass';
	return remove;
}

async function runTrials(steps: Steps, trials: Trials, signal: AbortSignal) {
	const tree = new PrivateTree();
	let removeStorage: (() => void) | undefined;
	try {
		if (Array.isArray(trials)) return await exercise(tree, steps, signal, trials);
		steps.trial = trials;
		if (trials === 'storage') removeStorage = await storage(tree, steps, signal);
		else if (trials === 'mcp') await mcpTrial(tree, steps, signal);
		else await checkout(tree, trials, steps, signal);
	} finally {
		if (steps.closure !== 'fail' && steps.controls !== 'fail' && steps.inventory !== 'fail') {
			steps.cleanup = 'fail';
			removeStorage?.();
			tree.remove();
			steps.cleanup = 'pass';
		}
	}
}

/** This experiment cannot reach a client launch, a live service or an installation branch. */
export async function boundary(args: string[], env: NodeJS.ProcessEnv, cancellation: AbortSignal) {
	const steps: Steps = {
		trial: 'not run',
		phase: 'setup',
		closure: 'not run',
		controls: 'not run',
		cleanup: 'not run',
	};
	const base = { mode: 'native-boundary', live: 'blocked', steps } as const;
	try {
		const trials = cancellation.aborted ? undefined : authorizedTrials(args, env);
		if (!trials) return { ...base, outcome: 'refused' };
		const timeout = AbortSignal.timeout(OVERALL_MS);
		const signal = AbortSignal.any([cancellation, timeout]);
		const deadline = performance.now() + OVERALL_MS;
		try {
			await runTrials(steps, trials, signal);
		} finally {
			// Report the whole-run limit independently of shorter recovery deadlines.
			if (timeout.aborted || performance.now() >= deadline) steps.overall = 'timeout';
		}
		if (!signal.aborted && !steps.overall) return { ...base, outcome: 'pass' };
	} catch {
		// Only the fixed phase and recovery labels may leave the disposable exercise.
	}
	return { ...base, outcome: 'fail' };
}

if (import.meta.main) {
	const controller = new AbortController();
	const interrupt = () => controller.abort();
	process.on('SIGINT', interrupt);
	process.on('SIGTERM', interrupt);
	try {
		const pinned = process.version === 'v24.20.0' && process.execArgv.length === 0;
		const args = pinned ? process.argv.slice(2) : [];
		const report = await boundary(args, process.env, controller.signal);
		process.stdout.write(`${JSON.stringify(report)}\n`);
		process.exitCode = report.outcome === 'pass' ? 0 : report.outcome === 'refused' ? 2 : 1;
	} finally {
		process.off('SIGINT', interrupt);
		process.off('SIGTERM', interrupt);
	}
}
