import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { run } from './run.ts';

it('previews by default and requires a single explicit apply flag', () => {
	for (const action of ['install', 'restore']) {
		expect(parseCommand([action, 'opencode'])).toEqual({
			name: 'client',
			command: { action, apply: false },
		});
		expect(parseCommand([action, 'opencode', '--apply'])).toMatchObject({
			command: { action, apply: true },
		});
	}
});

it.each([
	['install'],
	['install', 'unsupported'],
	['install', 'codex', '--apply'],
	['restore', 'codex'],
	['install', 'claude-code', '--apply'],
	['restore', 'claude-code'],
	['install', 'antigravity', '--apply'],
	['restore', 'antigravity'],
	['install', 'cursor', '--apply'],
	['restore', 'cursor'],
	['install', 'vscode', '--apply'],
	['restore', 'vscode'],
	['restore', 'unsupported', '--apply'],
	['restore', 'opencode', '--client-config=/other'],
	['install', 'opencode', '--apply', '--apply'],
	['install', 'opencode', '--workspace=/project'],
	['install', 'opencode', '--read-write'],
	['install', 'opencode', '--apply=false'],
])('rejects unsupported client commands before discovery: %s %s', (...args) => {
	expect(() => parseCommand(args)).toThrow(UsageError);
});

it('does not treat consent as proof of client compatibility', async () => {
	const { home, config } = syntheticRegistry();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	const input = Readable.from(['yes']);
	try {
		const result = await run(
			['install', 'opencode', '--apply'],
			input,
			new AbortController().signal,
		);
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).toContain('verified OpenCode');
		expect(input.readableDidRead).toBe(false);
	} finally {
		vi.unstubAllEnvs();
	}
});
