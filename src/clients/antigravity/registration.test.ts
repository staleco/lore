import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { antigravityConfig, stdioServer } from '../../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../../tests/helpers/syntheticRegistry.ts';
import { CLIENT_BYTES } from '../input.ts';
import { inspectAntigravity, registration } from './registration.ts';

const workspace = '/example/dashboard';
const notes = stdioServer('--workspace', workspace);
const remote = { serverUrl: 'https://example.invalid', headers: { Authorization: 'private' } };

it('recognizes a local candidate without returning its name, environment or tool filters', () => {
	const entry = {
		...notes,
		command: process.execPath,
		cwd: '/other',
		env: { TOKEN: 'private' },
		enabledTools: ['describe_docs'],
		disabledTools: ['private-tool'],
		tools: { describe_docs: { eager: true, background: 'off' } },
		timeoutSeconds: 600,
	};
	expect(registration({ mcpServers: { entry, remote } }, undefined, { workspace })).toEqual({
		registration: 'configured',
		mode: 'read-only',
		binding: 'same arguments',
	});
});

it('requires exact selection when multiple entries resemble Lore, including disabled ones', () => {
	const lore = { ...stdioServer('--config', '/policy', '--read-write'), disabled: true };
	const value = { mcpServers: { lore, notes } };
	expect(registration(value).registration).toBe('ambiguous');
	expect(registration(value, 'Notes').registration).toBe('missing');
	expect(registration(value, 'constructor').registration).toBe('missing');
	expect(registration(value, 'lore', { workspace })).toEqual({
		registration: 'disabled',
		mode: 'read-write',
		binding: 'different arguments',
	});
});

it('accepts default and unlimited client timeouts without changing launch evidence', () => {
	for (const timeoutSeconds of [0, -1]) {
		const lore = { ...notes, timeoutSeconds, disabled: false, enabledTools: [] };
		expect(registration({ mcpServers: { lore } }).registration).toBe('configured');
	}
});

it.each([
	remote,
	{ url: remote.serverUrl },
	{ ...notes, command: 'wrapper' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, command: '${NODE}' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, cwd: '${PLUGIN_ROOT}' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, env: { TOKEN: '${SECRET}' } },
	{ ...notes, variables: [{ name: 'SECRET' }] },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	stdioServer('--config', '/example/${PROJECT}/policy.json'),
])('withholds launch evidence for remote or unverifiable entries %#', (lore) => {
	expect(registration({ mcpServers: { lore } })).toEqual({
		registration: 'unknown',
		binding: 'unknown',
	});
});

it.each([
	{ ...notes, serverUrl: remote.serverUrl },
	{ ...notes, url: remote.serverUrl },
	{ ...notes, timeout: 60000 },
	{ ...notes, timeoutSeconds: 0.5 },
	{ ...notes, disabled: 'false' },
	{ ...notes, cwd: ' ' },
	{ ...notes, args: [false] },
	{ ...notes, env: { TOKEN: 1 } },
	{ ...notes, enabledTools: 'describe_docs' },
	{ ...notes, disabledTools: [''] },
	{ ...notes, tools: { inspect: { eager: 'true' } } },
	{ ...notes, tools: { inspect: { background: 'sometimes' } } },
	stdioServer('--workspace', workspace, '--config', '/policy'),
])('rejects conflicting transports, malformed settings and invalid bindings %#', (lore) => {
	expect(registration({ mcpServers: { lore } })).toEqual({
		registration: 'invalid',
		binding: 'unknown',
	});
});

it('requires one bounded strict JSON file and refuses a final symlink', () => {
	const { home } = syntheticRegistry();
	const { file, contents } = antigravityConfig(home, { notes });
	const inspect = (path: string) => inspectAntigravity({ platform: 'antigravity', file: path });
	const link = join(home, 'link.json');
	expect(inspect(link).registration).toBe('missing');
	symlinkSync(file, link);
	expect(inspect(link).registration).toBe('unknown');
	for (const invalid of [
		`/* comment */${contents}`,
		`{"mcpServers":{},${contents.slice(1)}`,
		'{"mcpServers":[]}',
		contents.padEnd(CLIENT_BYTES + 1),
	]) {
		writeFileSync(file, invalid);
		expect(inspect(file).registration).toBe('invalid');
	}
});
