import { existsSync, readlinkSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { expectRestrictedLaunches, host, OPT_IN, setup } from './nativeHost.ts';

const FLAG = '--root-read-experiment';
const EXPERIMENT = [...OPT_IN, FLAG];
const MAIN = '--preserve-symlinks-main';
const ENTRYPOINT = [...EXPERIMENT, MAIN];
const ENTRY_LABEL = { profile: 'root-read', entrypoint: 'preserve-symlinks-main' };

it('requires the exact experimental command and keeps the environment gate', async () => {
	const { run } = setup();
	for (const args of [
		[FLAG],
		[FLAG, ...OPT_IN],
		[...EXPERIMENT, FLAG],
		[...EXPERIMENT, '--live'],
		[...OPT_IN, `${FLAG}=/private`],
		[...OPT_IN, MAIN],
		[...OPT_IN, MAIN, FLAG],
		[...EXPERIMENT, '--preserve-symlinks'],
		[...EXPERIMENT, `${MAIN}=true`],
		[...ENTRYPOINT, MAIN],
		[...ENTRYPOINT, 'private.mts'],
	]) {
		expect((await run(args)).outcome).toBe('refused');
	}
	expect((await run(EXPERIMENT, { NODE_OPTIONS: 'private' })).outcome).toBe('refused');
	expect((await run(ENTRYPOINT, { NODE_OPTIONS: MAIN })).outcome).toBe('refused');
	expect(host.createServer).not.toHaveBeenCalled();
	expect(host.spawn).not.toHaveBeenCalled();
});

async function successfulRun(args: string[], mainFlags: string[] = []) {
	const { run, started, child } = setup();
	const result = run(args);
	const { root } = await started;
	const profile = expectRestrictedLaunches(join(root, 'home'), mainFlags);
	child.stdout.write('1234567pass\n');
	child.emit('close', 0);
	const report = await result;
	expect(report).toMatchObject({
		outcome: 'pass',
		live: 'blocked',
		steps: { phase: 'isolation', probe: 'pass', closure: 'pass', cleanup: 'pass' },
	});
	expect(existsSync(root)).toBe(false);
	return { profile, report };
}

it('adds only a literal root data read to every launch and never persists the choice', async () => {
	const experiment = await successfulRun(EXPERIMENT);
	const baseline = await successfulRun(OPT_IN);
	expect(baseline.profile).not.toMatch(/(?:literal|subpath)\s+"\/"/);
	expect(experiment.profile).toBe(`${baseline.profile}\n(allow file-read-data (literal "/"))`);
	expect(experiment.report).toHaveProperty('profile', 'root-read');
	expect(baseline.report).not.toHaveProperty('profile');
});

it('changes only the two staged main arguments under the same root-read policy', async () => {
	const selected = await successfulRun(ENTRYPOINT, [MAIN]);
	const original = await successfulRun(EXPERIMENT);
	expect(selected.profile).toBe(original.profile);
	expect(selected.report).toMatchObject(ENTRY_LABEL);
	expect(original.report).not.toHaveProperty('entrypoint');
});

it.each([
	[3, 'js\n', 'startup.mts'],
	[4, 'ts\n', 'probe.mts'],
] as const)('rejects a symlink after %i startup checks', async (prior, reply, name) => {
	const { run, started, child } = setup(prior);
	const result = run(ENTRYPOINT);
	const { root } = await started;
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const path = join(root, 'home', name);
	unlinkSync(path);
	symlinkSync('control', path);
	child.stdout.write(reply);
	child.emit('close', 0);
	expect(await result).toMatchObject({
		...ENTRY_LABEL,
		outcome: 'fail',
		steps: { probe: 'not run', closure: 'pass', cleanup: 'fail' },
	});
	expect(host.spawn).toHaveBeenCalledTimes(prior + 1);
	expect(readlinkSync(path)).toBe('control');
});

it.each([
	["Error: EPERM: operation not permitted, lstat '/private/open'", 'node-lstat'],
	["Error: EACCES: permission denied, stat '/private/lstat'", 'node-stat'],
	["Error: EPERM: operation not permitted, open '/private/realpath'", 'node-open'],
	["Error: EACCES: permission denied, realpath '/private/stat'", 'node-realpath'],
	["Error: EPERM: operation not permitted, readlink '/private/stat'", 'node-permission'],
	['Error: EPERM: operation not permitted, lst', 'node-permission'],
	['Error: EACCES: permission denied, open', 'node-permission'],
])('reports only a fixed label for a staged main failure (case %#)', async (message, probe) => {
	const { run, started, child, server } = setup(4);
	const result = run(ENTRYPOINT);
	const { root } = await started;
	child.stderr.write('node:fs:123\n  binding.lstat(private)\n\n');
	child.stderr.write(message);
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		...ENTRY_LABEL,
		outcome: 'fail',
		steps: { phase: 'typescript', probe, reached: 'none', closure: 'pass', cleanup: 'pass' },
	});
	expect(host.spawn).toHaveBeenCalledTimes(5);
	expect(child.kill).toHaveBeenCalledOnce();
	expect(server.close).toHaveBeenCalledOnce();
	expect(existsSync(root)).toBe(false);
});

it.each([
	{ name: 'baseline', args: OPT_IN, label: {} },
	{ name: 'experiment', args: EXPERIMENT, label: { profile: 'root-read' } },
])('stops on runtime-loop without switching profiles ($name)', async ({ args, label }) => {
	const { run, started, child, server } = setup(1);
	const result = run(args);
	const { root } = await started;
	child.stderr.write('Failed to initialize loop: private');
	expect(await result).toEqual({
		mode: 'native-preflight',
		live: 'blocked',
		...label,
		outcome: 'fail',
		steps: {
			phase: 'javascript',
			probe: 'runtime-loop',
			reached: 'none',
			closure: 'pass',
			cleanup: 'pass',
		},
	});
	expect(host.spawn).toHaveBeenCalledTimes(2);
	expect(child.kill).toHaveBeenCalledWith('SIGKILL');
	expect(server.close).toHaveBeenCalledOnce();
	expect(existsSync(root)).toBe(false);
});

it('still fails if the experimental probe can read the synthetic ancestor settings', async () => {
	const { run, started, child } = setup();
	const result = run(EXPERIMENT);
	const { root } = await started;
	child.stdout.write('1234fail\n');
	child.emit('close', 0);
	expect(await result).toMatchObject({
		profile: 'root-read',
		live: 'blocked',
		outcome: 'fail',
		steps: { phase: 'isolation', probe: 'read', reached: 'read', closure: 'pass', cleanup: 'pass' },
	});
	expect(existsSync(root)).toBe(false);
});
