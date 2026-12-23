import { PassThrough, Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { claudeConfig, stdioServer } from '../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import type { ProductEvent } from '../telemetry/events.ts';
import { SERVER_INFO } from '../version.ts';
import { run } from './run.ts';

it('measures parsed operations without forwarding focus text, arguments or CLI output', async () => {
	const events: ProductEvent[] = [];
	const invoke = (args: string[]) =>
		run(args, Readable.from([]), new AbortController().signal, (event) => events.push(event));
	const result = await invoke(['skill', 'show', 'review', '--focus', 'private topic']);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('private topic');
	expect((await invoke(['private-command'])).code).toBe(2);
	expect(events).toEqual([
		{
			event: 'lore_command_executed',
			interface: 'cli',
			command: 'skill',
			action: 'show',
			outcome: 'success',
			duration_ms: expect.any(Number),
		},
		{ event: 'lore_skill_used', interface: 'cli', skill: 'review' },
		{ event: 'lore_operation_failed', interface: 'cli', category: 'usage' },
	]);
});

it.each(['codex', 'claude-code'])(
	'interrupts unfinished %s input without returning partial evidence',
	async (platform) => {
		const { home } = syntheticRegistry();
		const options =
			platform === 'codex'
				? ['--client-registration-stdin']
				: [
						'--client-config',
						claudeConfig(home, { lore: stdioServer('--workspace', home) }).file,
						'--client-status-stdin',
					];
		const input = new PassThrough();
		const controller = new AbortController();
		const pending = run(['doctor', '--platform', platform, ...options], input, controller.signal);
		input.write('{"name":"private"');
		controller.abort();
		expect(await pending).toEqual({ code: 1, stdout: '', stderr: 'Diagnostics interrupted.\n' });
		expect(input.destroyed).toBe(true);
	},
);

it('rejects a registry mutation before I/O when already interrupted', async () => {
	const { home, config } = syntheticRegistry();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const result = await run(['init'], Readable.from([]), AbortSignal.abort());
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).toContain('interrupted');
	} finally {
		vi.unstubAllEnvs();
	}
});

it('reports the same manifest version and leaves stdin untouched for version and help', async () => {
	const stdin = Readable.from([]);
	const { signal } = new AbortController();
	for (const name of ['version', '--version']) {
		expect(await run([name], stdin, signal)).toEqual({
			code: 0,
			stdout: `lore ${SERVER_INFO.version}\n`,
			stderr: '',
		});
	}
	expect((await run(['--help'], stdin, signal)).stdout).toContain('--client-config');
	expect(stdin.readableDidRead).toBe(false);
});

it('rejects invalid input before reading a requested snapshot and omits the raw flag', async () => {
	const input = Readable.from([Buffer.from('private input')]);
	const result = await run(
		['status', '--platform', 'opencode', '--client-status-stdin', '--private-secret'],
		input,
		new AbortController().signal,
	);
	expect(result).toMatchObject({ code: 2, stdout: '' });
	expect(result.stderr).toContain('--help');
	expect(result.stderr).not.toContain('private');
	expect(input.readableDidRead).toBe(false);
});
