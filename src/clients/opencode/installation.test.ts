import {
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticAdapter } from '../../../tests/helpers/syntheticClient.ts';
import { linkRepository } from '../../registry/repositories.ts';
import { changeAdapter } from './installation.ts';

it('previews without writes and restores an absent plugin directory exactly', () => {
	const { directory, settings, file, plugins, plugin, receipt, client } = syntheticAdapter();
	const before = readFileSync(file);
	expect(changeAdapter(directory, 'install', false)).toBe('install');
	expect(existsSync(plugins)).toBe(false);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(changeAdapter(directory, 'install', true)).toBe('added');
	const original = statSync(plugin);
	expect(original.mode & 0o777).toBe(0o600);
	expect(statSync(receipt).mode & 0o777).toBe(0o600);
	expect(readFileSync(plugin, 'utf8')).not.toMatch(/private setting|atlas|meridian|--read-write/i);
	expect(changeAdapter(directory, 'install', true)).toBe('installed');
	expect(changeAdapter(directory, 'restore', false)).toBe('restore');
	expect(statSync(plugin).ino).toBe(original.ino);
	expect(changeAdapter(directory, 'restore', true)).toBe('removed');
	expect(changeAdapter(directory, 'restore', true)).toBe('absent');
	expect(readdirSync(client)).toEqual(['opencode.jsonc']);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
	expect(readFileSync(file)).toEqual(before);
});

it.each([true, false])(
	'preserves later settings and other plugins (pre-existing directory: %s)',
	(existing) => {
		const { directory, settings, plugins } = syntheticAdapter();
		if (existing) mkdirSync(plugins);
		changeAdapter(directory, 'install', true);
		writeFileSync(settings.file, 'unrelated new settings');
		const other = join(plugins, 'another.js');
		if (!existing) writeFileSync(other, 'new plugin');
		changeAdapter(directory, 'restore', true);
		expect(readFileSync(settings.file, 'utf8')).toBe('unrelated new settings');
		expect(readdirSync(plugins)).toEqual(existing ? [] : ['another.js']);
	},
);

it.each([
	'{invalid',
	'{"mcp":{"servers":{},"servers":{}}}',
	'{"mcp":{"lore":{"type":"local"}}}',
	'{"mcp":{"servers":{"lore":{"disabled":true}}}}',
	`{"mcp":{"servers":{"lore_${'a'.repeat(32)}":{"disabled":true}}}}`,
	'{"mcp":{"servers":{"other":{"command":["node","/old/src/mcp/server.ts"]}}}}',
	'{"mcp":{"servers":{"other":{"command":["node","/old/src/mcp/server.js"]}}}}',
	'{"mcp":{"servers":{"other":{"command":["lore-mcp","--workspace","/example"]}}}}',
])('refuses malformed or conflicting global settings: %s', (contents) => {
	const { directory, settings, plugins } = syntheticAdapter();
	writeFileSync(settings.file, contents);
	expect(() => changeAdapter(directory, 'install', true)).toThrow();
	expect(readFileSync(settings.file, 'utf8')).toBe(contents);
	expect(existsSync(plugins)).toBe(false);
});

it('refuses ambiguous configuration and locked storage without creating a plugin', () => {
	const { directory, client, lock, plugins } = syntheticAdapter();
	writeFileSync(lock, 'writer');
	expect(() => changeAdapter(directory, 'install', true)).toThrow('locked');
	writeFileSync(join(client, 'opencode.json'), '{}');
	expect(() => changeAdapter(directory, 'install', false)).toThrow('Ambiguous');
	expect(readFileSync(lock, 'utf8')).toBe('writer');
	expect(existsSync(plugins)).toBe(false);
});

it('refuses a plugin directory inside an unmarked mapped checkout', () => {
	const { directory, client, plugins } = syntheticAdapter();
	linkRepository(directory, 'atlas', client);
	expect(() => changeAdapter(directory, 'install', true)).toThrow();
	expect(existsSync(plugins)).toBe(false);
});

it('rejects linked plugin directories without touching their destination', () => {
	const { directory, plugins, atlas } = syntheticAdapter();
	symlinkSync(atlas.docsRoot, plugins);
	expect(() => changeAdapter(directory, 'install', true)).toThrow('links');
	expect(readdirSync(atlas.docsRoot)).toEqual([]);
});

it('does not adopt or remove a pre-existing plugin without a receipt', () => {
	const { directory, plugins, plugin, receipt } = syntheticAdapter();
	mkdirSync(plugins);
	writeFileSync(plugin, 'developer plugin');
	for (const action of ['install', 'restore'] as const) {
		expect(() => changeAdapter(directory, action, true)).toThrow('conflict');
	}
	expect(readFileSync(plugin, 'utf8')).toBe('developer plugin');
	expect(existsSync(receipt)).toBe(false);
});

it.each(['edited', 'replaced', 'shared', 'permissions', 'receipt', 'missing receipt'])(
	'preserves evidence and refuses both operations on a conflicting adapter: %s',
	(kind) => {
		const { directory, plugin, receipt, home } = syntheticAdapter();
		changeAdapter(directory, 'install', true);
		const other = join(home, 'other');
		if (kind === 'edited') writeFileSync(plugin, 'user changes');
		if (kind === 'replaced') {
			renameSync(plugin, other);
			writeFileSync(plugin, readFileSync(other), { mode: 0o600 });
		}
		if (kind === 'shared') linkSync(plugin, other);
		if (kind === 'permissions') chmodSync(plugin, 0o644);
		if (kind === 'receipt') writeFileSync(receipt, 'invalid');
		if (kind === 'missing receipt') renameSync(receipt, other);
		const before = readFileSync(plugin);
		for (const action of ['install', 'restore'] as const) {
			expect(() => changeAdapter(directory, action, true)).toThrow('conflict');
		}
		expect(readFileSync(plugin)).toEqual(before);
	},
);

it('writes reboot-safe v2 receipts and accepts legacy v1 receipts across shifted st_dev', () => {
	const { directory, plugins, plugin, receipt } = syntheticAdapter();
	expect(changeAdapter(directory, 'install', true)).toBe('added');
	const v2 = JSON.parse(readFileSync(receipt, 'utf8')) as Record<string, unknown>;
	expect(v2.version).toBe(2);
	expect(String(v2.plugin).split(':')).toHaveLength(2);
	expect(String(v2.directory).split(':')).toHaveLength(2);

	const fileStats = statSync(plugin, { bigint: true });
	const dirStats = statSync(plugins, { bigint: true });
	const shiftedDev = (fileStats.dev + 7n).toString();
	const legacyV1 = `${JSON.stringify({
		version: 1,
		plugin: `${shiftedDev}:${fileStats.ino}:${fileStats.birthtimeNs}`,
		directory: `${shiftedDev}:${dirStats.ino}:${dirStats.birthtimeNs}`,
		created: true,
	})}\n`;
	writeFileSync(receipt, legacyV1, { mode: 0o600 });
	chmodSync(receipt, 0o600);

	expect(changeAdapter(directory, 'install', false)).toBe('installed');
	expect(changeAdapter(directory, 'restore', false)).toBe('restore');
	expect(changeAdapter(directory, 'restore', true)).toBe('removed');
	expect(existsSync(plugin)).toBe(false);
	expect(existsSync(receipt)).toBe(false);
});

it('rejects tampered legacy v1 receipts with mismatched st_dev or extra keys', () => {
	const { directory, plugins, plugin, receipt } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	const fileStats = statSync(plugin, { bigint: true });
	const dirStats = statSync(plugins, { bigint: true });

	const mismatched = `${JSON.stringify({
		version: 1,
		plugin: `${fileStats.dev + 1n}:${fileStats.ino}:${fileStats.birthtimeNs}`,
		directory: `${fileStats.dev + 2n}:${dirStats.ino}:${dirStats.birthtimeNs}`,
		created: true,
	})}\n`;
	writeFileSync(receipt, mismatched, { mode: 0o600 });
	chmodSync(receipt, 0o600);
	expect(() => changeAdapter(directory, 'restore', true)).toThrow('conflict');

	const extraKey = `${JSON.stringify({
		version: 1,
		plugin: `${fileStats.dev + 1n}:${fileStats.ino}:${fileStats.birthtimeNs}`,
		directory: `${fileStats.dev + 1n}:${dirStats.ino}:${dirStats.birthtimeNs}`,
		created: true,
		extra: 1,
	})}\n`;
	writeFileSync(receipt, extraKey, { mode: 0o600 });
	chmodSync(receipt, 0o600);
	expect(() => changeAdapter(directory, 'restore', true)).toThrow('conflict');
});
