import { expect, it } from 'vitest';
import { parseCommand, UsageError } from './arguments.ts';

it('keeps explicit policy and client targets separate', () => {
	expect(
		parseCommand([
			'doctor',
			'--platform',
			'opencode',
			'--config=/atlas/policy.json',
			'--root',
			'/atlas/docs',
			'--client-config',
			'/settings/opencode.jsonc',
			'--server',
			'notes',
			'--client-status-stdin',
		]),
	).toEqual({
		name: 'doctor',
		target: {
			binding: { policyPath: '/atlas/policy.json', docsRoot: '/atlas/docs' },
			client: {
				platform: 'opencode',
				file: '/settings/opencode.jsonc',
				server: 'notes',
				stdin: true,
			},
		},
	});
});

it.each([
	['version', '--config', '/private'],
	['doctor', '--platform', 'unsupported'],
	['status', '--read-write'],
	['status', '--client-status-stdin'],
	['doctor', '--server', 'notes'],
	['status', '--config', '/one', '--config=/two'],
	['doctor', '--root', '/tree'],
	['status', '--config', 'relative.json'],
	['status', '--platform', 'opencode', '--client-config', 'relative.jsonc'],
	['status', '--platform'],
])('rejects invalid command arguments: %s %s', (...argv) => {
	expect(() => parseCommand(argv)).toThrow(UsageError);
});
