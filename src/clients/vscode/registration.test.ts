import { openSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { stdioServer, vscodeConfig } from '../../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../../tests/helpers/syntheticRegistry.ts';
import { CLIENT_BYTES } from '../input.ts';
import { inspectVSCode } from './registration.ts';

vi.mock(import('node:fs'), { spy: true });

const workspace = '/example/dashboard';
const notes = stdioServer('--workspace', workspace);
const remote = { type: 'http', url: 'https://example.invalid', headers: { Token: 'private' } };

function inspect(value: unknown) {
	const file = join(syntheticRegistry().home, 'renamed.json');
	writeFileSync(file, JSON.stringify(value));
	return inspectVSCode({ platform: 'vscode', file }, { workspace });
}

it('recognizes a portable Copilot launch without exposing tool filters or environment', () => {
	const launch = {
		...notes,
		type: 'local',
		command: process.execPath,
		cwd: '/another',
		env: { TOKEN: 'private' },
		tools: ['private-tool'],
	};
	expect(inspect({ mcpServers: { 'private-name': launch, remote } })).toEqual({
		platform: 'vscode',
		scope: 'explicit file',
		format: 'portable',
		registration: 'configured',
		mode: 'read-only',
		binding: 'same arguments',
		connection: 'unknown',
	});
});

it('accepts editor settings without evaluating inputs, sandbox rules or development mode', () => {
	const launch = {
		...notes,
		type: 'stdio',
		env: { PORT: 1234, OMIT: null, TOKEN: 'private' },
		dev: { watch: ['src/**'], debug: { type: 'node' } },
		sandboxEnabled: true,
		sandbox: { filesystem: { allowWrite: ['/private'] }, network: { allowedDomains: ['private'] } },
	};
	const result = inspect({
		servers: { notes: launch },
		inputs: [
			{ id: 'cmd', type: 'command', command: 'private', args: { secret: 'private' } },
			{ id: 'pick', type: 'pickString', description: 'private', options: [{ value: 'private' }] },
		],
		sandbox: { filesystem: { denyRead: ['/private'] } },
	});
	expect(result).toMatchObject({
		format: 'editor-managed',
		registration: 'configured',
		mode: 'read-only',
		binding: 'same arguments',
	});
	expect(JSON.stringify(result)).not.toMatch(/private|notes|secret|TOKEN/i);
});

it.each(['portable', 'editor-managed'] as const)(
	'requires exact selection between a %s launch and remote lore entry',
	(format) => {
		const servers = { notes: stdioServer('--config', '/policy', '--read-write'), lore: remote };
		const { file } = vscodeConfig(syntheticRegistry().home, servers, format);
		const target = { platform: 'vscode', file } as const;
		expect(inspectVSCode(target).registration).toBe('ambiguous');
		expect(inspectVSCode({ ...target, server: 'Notes' }).registration).toBe('missing');
		expect(inspectVSCode({ ...target, server: 'lore' }).registration).toBe('unknown');
		expect(inspectVSCode({ ...target, server: 'notes' }, { workspace })).toMatchObject({
			format,
			registration: 'configured',
			mode: 'read-write',
			binding: 'different arguments',
		});
	},
);

it('reads the same JSONC bytes once and never opens the referenced environment file', () => {
	const { home } = syntheticRegistry();
	const envFile = join(home, 'private-vars');
	writeFileSync(envFile, 'TOKEN=private');
	const { file } = vscodeConfig(home, { notes: { ...notes, envFile } });
	vi.mocked(openSync).mockClear();
	vi.mocked(readFileSync).mockClear();
	const result = inspectVSCode({ platform: 'vscode', file }, { workspace });
	expect(vi.mocked(openSync).mock.calls.map(([path]) => path)).toEqual([file]);
	expect(readFileSync).not.toHaveBeenCalled();
	expect(result).toMatchObject({ format: 'editor-managed', registration: 'unknown' });
	expect(result.binding).toBe('unknown');
	expect(result.mode).toBeUndefined();
});

it.each([
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ mcpServers: { notes: { ...notes, env: { TOKEN: '${PRIVATE:-fallback}' } } } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ mcpServers: { notes: { ...notes, tools: ['${PRIVATE}'] } } },
	{ servers: { notes: { ...notes, command: 'wrapper' } } },
	{ servers: { notes: { ...notes, type: 'local' } } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ servers: { notes: { ...notes, cwd: '${workspaceFolder}' } } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ servers: { notes: stdioServer('--workspace', '${input:private}') } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ servers: { notes: { ...notes, dev: { watch: '${env:PRIVATE}' } } } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ servers: { notes }, sandbox: { filesystem: { denyRead: ['${workspaceFolder}'] } } },
])('withholds evidence for indirect or substituted launches %#', (value) => {
	const result = inspect(value);
	expect(result).toMatchObject({ registration: 'unknown', binding: 'unknown' });
	expect(result.mode).toBeUndefined();
	expect(JSON.stringify(result)).not.toMatch(/private|workspaceFolder|TOKEN/i);
});

it.each([
	{ servers: { notes }, mcpServers: { notes } },
	{ mcpServers: { notes }, inputs: [] },
	{ mcpServers: { notes: { ...notes, type: 'sse' } } },
	{ mcpServers: { notes: { ...notes, env: { TOKEN: null } } } },
	{ mcpServers: { notes: { ...notes, tools: [' '] } } },
	{ mcpServers: { notes: { ...notes, envFile: 'vars' } } },
	{ servers: { notes: { ...notes, url: remote.url } } },
	{ servers: { notes: { ...notes, tools: ['*'] } } },
	{ servers: { notes: { ...notes, env: { FLAG: true } } } },
	{ servers: { notes: { ...notes, envFile: ' ' } } },
	{ servers: { notes: { ...notes, cwd: false } } },
	{ servers: { notes: { ...notes, dev: { debug: { type: 'unknown' } } } } },
	{ servers: { notes: { ...notes, sandboxEnabled: 'false' } } },
	{ servers: { notes }, sandbox: { network: { allowedDomains: ['*'] } } },
	{ servers: { notes }, inputs: [{ id: 'x', type: 'command' }] },
	{ servers: { notes }, inputs: Array(2).fill({ id: 'x', type: 'command', command: 'private' }) },
	{ servers: { notes: stdioServer('--workspace', workspace, '--config', '/policy') } },
])('rejects mixed schemas, transports and malformed launch settings %#', (value) => {
	expect(inspect(value).registration).toBe('invalid');
});

it('allows JSONC only with editor servers and keeps duplicate, depth, size and link checks', () => {
	const { home } = syntheticRegistry();
	const file = join(home, '.mcp.json');
	const read = () => inspectVSCode({ platform: 'vscode', file });
	expect(read()).toMatchObject({ format: 'unknown', registration: 'missing' });
	const map = JSON.stringify({ notes });
	writeFileSync(file, `/* editor */{"servers":${map},}`);
	expect(read()).toMatchObject({ format: 'editor-managed', registration: 'configured' });
	const link = join(home, 'link.json');
	symlinkSync(file, link);
	expect(inspectVSCode({ platform: 'vscode', file: link }).registration).toBe('unknown');
	for (const text of [
		`/* portable */{"mcpServers":${map}}`,
		`{"mcpServers":${map},}`,
		`{"servers":{}, /* duplicate */ "servers":${map}}`,
		`{"servers":{"notes":${JSON.stringify(notes)},"other":${'['.repeat(63)}0${']'.repeat(63)}}}`,
		`{"servers":${map}}`.padEnd(CLIENT_BYTES + 1),
	]) {
		writeFileSync(file, text);
		expect(read().registration).toBe('invalid');
	}
});
