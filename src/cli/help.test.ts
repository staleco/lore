import { readdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { parseCommand } from './arguments.ts';
import { HELP_PATHS } from './help.ts';
import { run } from './run.ts';

it('shows the same global usage with no arguments, help or --help', async () => {
	const stdin = Readable.from([]);
	const signal = AbortSignal.abort();
	const global = await run([], stdin, signal);
	expect(global).toMatchObject({ code: 0, stderr: '' });
	expect(global.stdout).toContain('lore help [COMMAND');
	expect(global.stdout).toContain('lore COMMAND [SUBCOMMAND ...] --help');
	for (const name of ['help', '--help']) expect(await run([name], stdin, signal)).toEqual(global);
});

it('offers equivalent help for every command path without dispatching or reading stdin', async () => {
	const stdin = Readable.from(['private input']);
	const signal = AbortSignal.abort();
	for (const path of HELP_PATHS) {
		const words = path.split(' ');
		const result = await run(['help', ...words], stdin, signal);
		expect(result, path).toMatchObject({ code: 0, stderr: '' });
		expect(result.stdout, path).toContain(`Usage:\n  lore ${path}`);
		expect(await run([...words, '--help'], stdin, signal), path).toEqual(result);
	}
	expect(stdin.readableDidRead).toBe(false);
});

it('provides parseable examples and related commands without executing them', async () => {
	for (const path of HELP_PATHS) {
		const { stdout } = await run(
			['help', ...path.split(' ')],
			Readable.from([]),
			AbortSignal.abort(),
		);
		const [, examples = ''] = stdout.split('Example:\n');
		const calls = examples.match(/^ +lore .+$/gm) ?? [];
		expect(calls.length, path).toBeGreaterThan(0);
		for (const call of calls) {
			// Examples use plain words or double-quoted phrases.
			const words = call.match(/"[^"]*"|\S+/g) ?? [];
			expect(
				() => parseCommand(words.slice(1).map((word) => word.replaceAll('"', ''))),
				call,
			).not.toThrow();
		}
	}
});

it('lists immediate subcommands and scopes options to the requested action', async () => {
	const page = async (...words: string[]) =>
		(await run([...words, '--help'], Readable.from([]), AbortSignal.abort())).stdout;
	const project = await page('project');
	for (const action of ['add', 'list', 'show', 'remove']) expect(project).toContain(`  ${action} `);
	const add = await page('project', 'add');
	expect(add).toContain('--config PATH');
	expect(add).toContain('--read-write');
	expect(add).not.toContain('--unlink');
	expect(await page('install')).toContain('--experimental');
	expect(await page('restore', 'opencode')).not.toContain('--experimental');
	expect(await page('skill', 'progress', 'clear')).toContain('--apply');
	expect(await page('skill', 'progress', 'show')).not.toContain('--apply');
	expect(await page('status')).toContain('--workspace');
	expect(await page('doctor')).not.toContain('--workspace');
});

it('returns help for mutating commands without initializing a registry or installing a client', async () => {
	const { home, config } = syntheticRegistry();
	const cwd = vi.spyOn(process, 'cwd').mockReturnValue(home);
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		for (const words of [['init'], ['install', 'opencode'], ['skill', 'progress', 'clear']]) {
			const result = await run(
				[...words, '--help'],
				Readable.from([]),
				new AbortController().signal,
			);
			expect(result.code).toBe(0);
		}
		expect(readdirSync(home)).toEqual([]);
	} finally {
		cwd.mockRestore();
		vi.unstubAllEnvs();
	}
});

it.each([
	['help', 'private-topic'],
	['project', 'private-action', '--help'],
	['help', 'skill', 'progress', 'unknown'],
	['help', 'project add'],
	['help', 'project', 'show', 'private-id'],
	['install', 'opencode', '--apply', '--help'],
	['status', '--json', '--help'],
	['help', 'version', '--json'],
	['--help', '--help'],
])('rejects unknown topics and mixed arguments with sanitized guidance: %s %s', async (...argv) => {
	const result = await run(argv, Readable.from([]), AbortSignal.abort());
	expect(result).toMatchObject({ code: 2, stdout: '' });
	expect(result.stderr).toContain('lore --help');
	expect(result.stderr).not.toContain('private');
});
