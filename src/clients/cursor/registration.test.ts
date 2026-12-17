import { openSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { cursorConfig, stdioServer } from '../../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../../tests/helpers/syntheticRegistry.ts';
import { CLIENT_BYTES } from '../input.ts';
import { inspectCursor } from './registration.ts';

vi.mock(import('node:fs'), { spy: true });

const workspace = '/example/dashboard';
const notes = stdioServer('--workspace', workspace);
const remote = { url: 'https://example.invalid', auth: { CLIENT_SECRET: 'private' } };

it('recognizes implied stdio and returns only literal launch facts', () => {
	const { home } = syntheticRegistry();
	const { file } = cursorConfig(home, {
		'private-name': { ...notes, command: process.execPath, env: { TOKEN: 'private' } },
		remote,
	});
	expect(inspectCursor({ platform: 'cursor', file }, { workspace })).toEqual({
		platform: 'cursor',
		scope: 'explicit file',
		registration: 'configured',
		mode: 'read-only',
		binding: 'same arguments',
		connection: 'unknown',
	});
});

it('requires an exact name to distinguish a local launch from a remote lore entry', () => {
	const { home } = syntheticRegistry();
	const { file } = cursorConfig(home, {
		notes: { ...stdioServer('--config', '/policy', '--read-write'), type: 'stdio' },
		lore: remote,
	});
	const target = { platform: 'cursor', file } as const;
	expect(inspectCursor(target).registration).toBe('ambiguous');
	expect(inspectCursor({ ...target, server: 'Notes' }).registration).toBe('missing');
	expect(inspectCursor({ ...target, server: 'lore' }).registration).toBe('unknown');
	expect(inspectCursor({ ...target, server: 'notes' }, { workspace })).toMatchObject({
		registration: 'configured',
		mode: 'read-write',
		binding: 'different arguments',
	});
});

it('opens only the selected JSON file even when envFile names a readable file', () => {
	const { home } = syntheticRegistry();
	const envFile = join(home, 'synthetic-vars');
	writeFileSync(envFile, 'TOKEN=private');
	const { file } = cursorConfig(home, { notes: { ...notes, envFile } });
	vi.mocked(openSync).mockClear();
	vi.mocked(readFileSync).mockClear();
	const result = inspectCursor({ platform: 'cursor', file }, { workspace });
	expect(vi.mocked(openSync).mock.calls.map(([path]) => path)).toEqual([file]);
	expect(readFileSync).not.toHaveBeenCalled();
	expect(result.registration).toBe('unknown');
	expect(result.binding).toBe('unknown');
	expect(result.mode).toBeUndefined();
});

it.each([
	{ ...notes, command: 'wrapper' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, command: '${userHome}/node' },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	stdioServer('--workspace', '${workspaceFolder}'),
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, env: { TOKEN: '${env:SECRET}' } },
	// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic client placeholder syntax
	{ ...notes, envFile: '${workspaceFolder}/vars' },
	{ type: 'sse', url: remote.url, headers: { Authorization: 'private' } },
])('withholds mode and binding for an unverifiable launch %#', (lore) => {
	const { file } = cursorConfig(syntheticRegistry().home, { lore });
	const result = inspectCursor({ platform: 'cursor', file }, { workspace });
	expect(result).toMatchObject({ registration: 'unknown', binding: 'unknown' });
	expect(result.mode).toBeUndefined();
	expect(JSON.stringify(result)).not.toMatch(/private|SECRET|example|workspaceFolder/i);
});

it.each([
	{ ...notes, url: remote.url },
	{ ...notes, type: 'http' },
	{ type: 'stdio', url: remote.url },
	{ ...remote, envFile: 'vars' },
	{ ...notes, type: false },
	{ ...notes, args: [1] },
	{ ...notes, env: { TOKEN: false } },
	{ ...notes, envFile: ' ' },
	{ ...notes, envFile: ['vars'] },
	{ ...notes, disabled: true },
	{ ...stdioServer('--workspace', workspace, '--config', '/policy'), envFile: 'vars' },
])('rejects mixed transports, invalid settings and conflicting selectors %#', (lore) => {
	const { file } = cursorConfig(syntheticRegistry().home, { lore });
	expect(inspectCursor({ platform: 'cursor', file }).registration).toBe('invalid');
});

it('requires bounded strict JSON and refuses a final symlink', () => {
	const { home } = syntheticRegistry();
	const { file, contents } = cursorConfig(home, { notes });
	const inspect = (file: string) => inspectCursor({ platform: 'cursor', file }).registration;
	const link = join(home, 'link.json');
	expect(inspect(link)).toBe('missing');
	symlinkSync(file, link);
	expect(inspect(link)).toBe('unknown');
	const nested = '['.repeat(64) + ']'.repeat(64);
	for (const text of [
		`/* comment */${contents}`,
		`{"mcpServers":{},${contents.slice(1)}`,
		`{"mcpServers":{"notes":${JSON.stringify(notes)},"other":${nested}}}`,
		contents.padEnd(CLIENT_BYTES + 1),
	]) {
		writeFileSync(file, text);
		expect(inspect(file)).toBe('invalid');
	}
});
