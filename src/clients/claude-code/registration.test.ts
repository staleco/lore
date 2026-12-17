import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { claudeConfig, claudeInit, stdioServer } from '../../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../../tests/helpers/syntheticRegistry.ts';
import { CLIENT_BYTES } from '../input.ts';
import { inspectClaudeCode, registration } from './registration.ts';

const policy = { policyPath: '/example/atlas/policy.json' };
const notes = stdioServer('--config', policy.policyPath);

it('recognizes implicit stdio and compares literal selectors without opening a project', () => {
	const value = { mcpServers: { notes, other: { type: 'http', url: 'https://example.invalid' } } };
	expect(registration(value, undefined, policy)).toEqual({
		name: 'notes',
		registration: 'configured',
		binding: 'same arguments',
		mode: 'read-only',
	});
	expect(registration(value, 'other')).toEqual({ registration: 'unknown', binding: 'unknown' });
	expect(registration(value, 'Notes').registration).toBe('missing');
	expect(registration(value, 'constructor').registration).toBe('missing');
});

it('requires explicit selection for competing registrations even when one is named lore', () => {
	const workspace = '/example/dashboard';
	const lore = {
		...stdioServer('--workspace', workspace, '--read-write'),
		type: 'stdio',
		command: process.execPath,
		env: { TOKEN: 'private' },
		timeout: 60000,
	};
	const value = { mcpServers: { lore, notes } };
	expect(registration(value).registration).toBe('ambiguous');
	expect(registration(value, 'lore', { workspace })).toEqual({
		name: 'lore',
		registration: 'configured',
		binding: 'same arguments',
		mode: 'read-write',
	});
	expect(registration(value, 'lore', policy).binding).toBe('different arguments');
});

it.each([
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, command: '${NODE:-node}' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	stdioServer('--workspace', '${CLAUDE_PROJECT_DIR}'),
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	stdioServer('--config', '/example/${PROJECT:-atlas}/policy.json'),
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, env: { TOKEN: '${SECRET}' } },
	{ ...notes, command: 'wrapper' },
	{ ...notes, args: ['/other/src/mcp/server.ts', '--config', policy.policyPath] },
])('withholds the name and mode for an unverifiable launch %#', (lore) => {
	expect(registration({ mcpServers: { lore } })).toEqual({
		registration: 'unknown',
		binding: 'unknown',
	});
});

it.each([
	{ mcpServers: [] },
	{ mcpServers: { notes }, projects: {} },
	{ mcpServers: { lore: { ...notes, args: [false] } } },
	{ mcpServers: { lore: { ...notes, env: { TOKEN: 1 } } } },
	{ mcpServers: { lore: { ...notes, type: 'stdio', url: 'https://example.invalid' } } },
	{ mcpServers: { lore: stdioServer('--config', '/one', '--workspace', '/two') } },
	{ mcpServers: { lore: stdioServer('--workspace', '/app', '--read-write', '--read-only') } },
])('rejects invalid configurations and conflicting launch options %#', (value) => {
	expect(registration(value)).toEqual({ registration: 'invalid', binding: 'unknown' });
});

it('bounds strict JSON, refuses final symlinks and leaves unrequested stdin alone', async () => {
	const { home } = syntheticRegistry();
	const { file, contents } = claudeConfig(home, { notes });
	const input = Readable.from([Buffer.from('unused')]);
	const signal = new AbortController().signal;
	const inspect = (path: string) =>
		inspectClaudeCode(
			{ platform: 'claude-code', file: path, stdin: false },
			undefined,
			input,
			signal,
		);
	const link = join(home, 'linked.json');
	expect((await inspect(link)).registration).toBe('missing');
	symlinkSync(file, link);
	expect((await inspect(link)).registration).toBe('unknown');
	for (const bytes of [
		`/* comment */${contents}`,
		`{"mcpServers":{},${contents.slice(1)}`,
		Buffer.from([0xff]),
		contents.padEnd(CLIENT_BYTES + 1),
	]) {
		writeFileSync(file, bytes);
		expect((await inspect(file)).registration).toBe('invalid');
	}
	expect(input.readableDidRead).toBe(false);
});

it('does not match a connected name when the inspected command is unsupported', async () => {
	const { home } = syntheticRegistry();
	const { file } = claudeConfig(home, { lore: { command: 'wrapper', args: [] } });
	const result = await inspectClaudeCode(
		{ platform: 'claude-code', file, stdin: true, server: 'lore' },
		undefined,
		Readable.from([Buffer.from(JSON.stringify(claudeInit('lore')))]),
		new AbortController().signal,
	);
	expect(result).toMatchObject({
		registration: 'unknown',
		snapshot: 'supplied',
		connection: 'unknown',
	});
});
