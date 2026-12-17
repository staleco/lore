import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { runDocument } from '../../../src/cli/documents.ts';
import { readRegistry } from '../../../src/registry/storage.ts';
import * as fixtures from './fixtures.ts';
import { manual } from './manual.ts';

function terminal() {
	const input = Object.assign(new PassThrough(), { isTTY: true });
	const output = Object.assign(new PassThrough(), { isTTY: true });
	let text = '';
	output.on('data', (chunk: Buffer) => {
		text += chunk.toString();
	});
	return { input, output, text: () => text };
}

function start() {
	const io = terminal();
	const controller = new AbortController();
	const prepare = vi.spyOn(fixtures, 'manualFixtures');
	const outcome = manual(['--synthetic'], io, controller.signal);
	const tree = prepare.mock.calls[0]?.[0];
	if (!tree) throw new Error('Expected manualFixtures call');
	onTestFinished(() => {
		controller.abort();
		vi.unstubAllEnvs();
		if (existsSync(tree.root)) tree.remove();
	});
	return { ...io, controller, outcome, root: tree.root };
}

it('selects two read-only projects and denies unrelated and nested checkouts without client settings', async () => {
	const { root, input, text, outcome } = start();
	const config = join(root, 'home', '.config');
	vi.stubEnv('XDG_CONFIG_HOME', config);
	expect(text()).toContain(basename(root));
	expect(text()).not.toContain('/');
	expect(existsSync(join(config, 'opencode'))).toBe(false);
	const { projects } = readRegistry(join(config, 'lore'));
	expect(projects.map(({ id, readOnly }) => [id, readOnly])).toEqual([
		['atlas', true],
		['meridian', true],
	]);
	for (const project of ['atlas', 'meridian']) {
		const workspace = join(root, project, 'src');
		expect(runDocument({ action: 'search', query: 'only', workspace }).stdout).toBe(
			`common.md\n  1: ${project}-only\n`,
		);
		expect(runDocument({ action: 'read', path: 'common.md', workspace })).toEqual({
			code: 0,
			stdout: `${project}-only`,
			stderr: '',
		});
	}
	for (const path of ['unlinked', 'atlas/src/nested']) {
		const workspace = join(root, path);
		const result = runDocument({ action: 'read', path: 'common.md', workspace });
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).toContain('No project linked');
	}
	input.write('done\n');
	expect(await outcome).toBe('removed');
	expect(existsSync(root)).toBe(false);
});

it('refuses missing consent, external targets and noninteractive input before setup', async () => {
	const io = terminal();
	const controller = new AbortController();
	const prepare = vi.spyOn(fixtures, 'manualFixtures');
	for (const args of [[], ['--live'], ['--synthetic', '--home', '/example']]) {
		expect(await manual(args, io, controller.signal)).toBe('refused');
	}
	io.input.isTTY = false;
	expect(await manual(['--synthetic'], io, controller.signal)).toBe('refused');
	io.input.isTTY = true;
	io.output.isTTY = false;
	expect(await manual(['--synthetic'], io, controller.signal)).toBe('refused');
	expect(prepare).not.toHaveBeenCalled();
	expect(io.text()).toBe('');
});

it('cleans up a failed setup before handing out the trial name', async () => {
	const io = terminal();
	let root = '';
	vi.spyOn(fixtures, 'manualFixtures').mockImplementationOnce((tree) => {
		root = tree.root;
		tree.directory(root, 'partial');
		throw new Error('private');
	});
	expect(await manual(['--synthetic'], io, new AbortController().signal)).toBe('failed');
	expect(io.text()).toBe('');
	expect(root).not.toBe('');
	expect(existsSync(root)).toBe(false);
});

it.each(['cancel', 'timeout', 'eof', 'bad input'])('retains the trial on %s', async (stop) => {
	vi.useFakeTimers();
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const { controller, root, input, text, outcome } = start();
	if (stop === 'cancel') controller.abort(new Error('private'));
	if (stop === 'timeout') vi.advanceTimersByTime(15 * 60_000);
	if (stop === 'eof') input.end();
	if (stop === 'bad input') input.write('done\nprivate\n');
	expect(await outcome).toBe('retained');
	expect(existsSync(join(root, 'atlas/docs/common.md'))).toBe(true);
	expect(text()).not.toContain('private');
});

it('keeps the complete tree if a reader leaves an unknown file', async () => {
	const { root, input, outcome, text } = start();
	const extra = join(root, 'meridian', 'unexpected');
	writeFileSync(extra, 'private', { flag: 'wx' });
	try {
		input.write('done\n');
		expect(await outcome).toBe('retained');
		expect(readFileSync(extra, 'utf8')).toBe('private');
		expect(existsSync(join(root, 'atlas/docs/common.md'))).toBe(true);
		expect(text()).not.toContain('private');
	} finally {
		unlinkSync(extra);
	}
});
