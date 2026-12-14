import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it, onTestFinished, vi } from 'vitest';
import * as evidence from './evidence.ts';
import { verify } from './run.ts';

const OPT_IN = ['--synthetic', '--publish-and-restore'];

it('runs the standalone entrypoint with no installed client or inherited Node options', async () => {
	const script = join(import.meta.dirname, 'run.ts');
	const { stdout, stderr } = await promisify(execFile)(process.execPath, [script, ...OPT_IN], {
		env: { TMPDIR: process.env.TMPDIR, TOKEN: 'synthetic-secret' },
		maxBuffer: 2048,
		timeout: 25_000,
		killSignal: 'SIGKILL',
	});
	expect(stderr).toBe('');
	expect(JSON.parse(stdout)).toEqual({
		mode: 'synthetic',
		live: 'blocked',
		outcome: 'pass',
		steps: {
			environment: 'pass',
			fixtures: 'pass',
			publication: 'pass',
			host: 'pass',
			sessions: 'pass',
			closure: 'pass',
			restoration: 'pass',
			cleanup: 'pass',
		},
	});
}, 30_000);

it('refuses missing consent, live builds, external targets and inherited service overrides', async () => {
	const signal = new AbortController().signal;
	for (const args of [
		[],
		['--synthetic'],
		['--live', '--publish-and-restore'],
		[...OPT_IN, '--home', '/synthetic'],
		[...OPT_IN, '--registry', '/synthetic'],
		[...OPT_IN, '--server', 'http://example.invalid'],
	]) {
		const report = await verify(args, {}, signal);
		expect(report.outcome).toBe('refused');
		expect(report.steps.environment).toBe('not run');
	}
	for (const key of ['OPENCODE_SERVER_URL', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_DB']) {
		const report = await verify(OPT_IN, { [key]: 'synthetic-secret' }, signal);
		expect(report.outcome).toBe('refused');
		expect(JSON.stringify(report)).not.toContain('synthetic-secret');
	}
});

it('restores after cancellation while a published candidate has a running child', async () => {
	const controller = new AbortController();
	let root = '';
	vi.spyOn(evidence, 'checkHost').mockImplementationOnce(async (data, plugin, children) => {
		root = data.tree.root;
		expect(existsSync(plugin)).toBe(true);
		const child = children.start(['-e', 'process.stdin.resume()']);
		const pending = child.request();
		controller.abort(new Error('synthetic-secret'));
		await pending;
	});
	const report = await verify(OPT_IN, {}, controller.signal);
	expect(controller.signal.aborted).toBe(true);
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({
		host: 'fail',
		sessions: 'not run',
		closure: 'pass',
		restoration: 'pass',
		cleanup: 'pass',
	});
	expect(existsSync(root)).toBe(false);
	expect(JSON.stringify(report)).not.toContain('synthetic-secret');
});

it('keeps malformed host output private and restores after the failed observation', async () => {
	const checkHost = evidence.checkHost;
	vi.spyOn(evidence, 'checkHost').mockImplementationOnce(async (data, plugin, children) => {
		await checkHost(data, plugin, {
			...children,
			start: () => children.start(['-e', `process.stdout.write('synthetic-secret\\n')`]),
		});
	});
	const report = await verify(OPT_IN, {}, new AbortController().signal);
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({ host: 'fail', restoration: 'pass', cleanup: 'pass' });
	expect(JSON.stringify(report)).not.toContain('synthetic-secret');
});

it('reports incomplete recovery and retains the run when adapter ownership changes', async () => {
	let loader = '';
	vi.spyOn(evidence, 'checkHost').mockImplementationOnce((data, plugin) => {
		onTestFinished(() => rmSync(data.tree.root, { recursive: true, force: true }));
		loader = plugin;
		writeFileSync(loader, 'synthetic-secret');
		return Promise.resolve();
	});
	const report = await verify(OPT_IN, {}, new AbortController().signal);
	expect(report.outcome).toBe('fail');
	expect(report.steps).toMatchObject({ host: 'fail', restoration: 'fail', cleanup: 'not run' });
	expect(JSON.stringify(report)).not.toContain('synthetic-secret');
	expect(readFileSync(loader, 'utf8')).toBe('synthetic-secret');
});
