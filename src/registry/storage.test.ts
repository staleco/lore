import {
	chmodSync,
	existsSync,
	linkSync,
	readFileSync,
	readdirSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { openDirectory } from './location.ts';
import { initializeRegistry, readRegistry, updateRegistry } from './storage.ts';
import { MAX_REGISTRY_BYTES } from './types.ts';

it('creates private storage only on init, preserving valid files and unrelated settings', () => {
	const { directory, file } = syntheticRegistry();
	expect(() => readRegistry(directory)).toThrow('lore init');
	expect(existsSync(directory)).toBe(false);
	expect(initializeRegistry(directory)).toBe(true);
	expect(statSync(directory).mode & 0o777).toBe(0o700);
	expect(statSync(file).mode & 0o777).toBe(0o600);
	const other = join(directory, 'config.json');
	writeFileSync(other, 'unrelated');
	const before = statSync(file).ino;
	expect(initializeRegistry(directory)).toBe(false);
	expect(statSync(file).ino).toBe(before);
	expect(readFileSync(other, 'utf8')).toBe('unrelated');
	expect(readRegistry(directory)).toEqual({
		schemaVersion: 1,
		discovery: 'explicit',
		projects: [],
		repositories: [],
	});
});

it('preserves malformed, oversized and future registries on init and on update', () => {
	const { directory, file } = syntheticRegistry();
	initializeRegistry(directory);
	for (const data of ['bad JSON', '{"schemaVersion":2}', 'x'.repeat(MAX_REGISTRY_BYTES + 1)]) {
		writeFileSync(file, data);
		expect(() => initializeRegistry(directory)).toThrow();
		expect(() => updateRegistry(directory, (value) => value)).toThrow();
		expect(readFileSync(file, 'utf8')).toBe(data);
		expect(readdirSync(directory)).toEqual(['projects.json']);
	}
});

it('rejects overly broad file permissions, hard links and dangling destinations', () => {
	const { directory, file, home } = syntheticRegistry();
	initializeRegistry(directory);
	chmodSync(file, 0o644);
	expect(() => readRegistry(directory)).toThrow('Unsafe');
	chmodSync(file, 0o600);
	linkSync(file, join(home, 'alias'));
	expect(() => initializeRegistry(directory)).toThrow('Unsafe');
	const other = syntheticRegistry();
	openDirectory(other.directory, true);
	const missing = join(other.home, 'missing');
	symlinkSync(missing, other.file);
	expect(() => initializeRegistry(other.directory)).toThrow('Unsafe');
	expect(existsSync(missing)).toBe(false);
});
