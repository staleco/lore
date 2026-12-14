import { fsyncSync, linkSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { initializeRegistry, updateRegistry } from './storage.ts';

// Force races at the actual publication boundary, independent of scheduler timing.
vi.mock(import('node:fs'), async (importOriginal) => {
	const fs = await importOriginal();
	return {
		...fs,
		linkSync: vi.fn(fs.linkSync),
		renameSync: vi.fn(fs.renameSync),
		fsyncSync: vi.fn(fs.fsyncSync),
	};
});

it('preserves the winner of competing initialization', async () => {
	const { directory, file } = syntheticRegistry();
	const fs = await vi.importActual<{ linkSync: typeof linkSync }>('node:fs');
	vi.mocked(linkSync).mockImplementationOnce((temp, destination) => {
		writeFileSync(destination, 'winner', { flag: 'wx', mode: 0o600 });
		fs.linkSync(temp, destination);
	});
	expect(() => initializeRegistry(directory)).toThrow('changed');
	expect(readFileSync(file, 'utf8')).toBe('winner');
	expect(readdirSync(directory)).toEqual(['projects.json']);
});

it('preserves the last published registry on interruption and permits a retry', () => {
	const { directory, file } = syntheticRegistry();
	initializeRegistry(directory);
	const before = readFileSync(file);
	vi.mocked(renameSync).mockImplementationOnce(() => {
		throw new Error('private interruption');
	});
	expect(() => updateRegistry(directory, (value) => ({ ...value }))).toThrow('I/O failed');
	expect(readFileSync(file)).toEqual(before);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(updateRegistry(directory, (value) => ({ ...value }))).toBe(true);
});

it('cleans up a failed staging write without touching an unrelated orphan', () => {
	const { directory, file } = syntheticRegistry();
	initializeRegistry(directory);
	const before = readFileSync(file);
	const orphan = `${directory}/.projects-abandoned.tmp`;
	writeFileSync(orphan, 'unrelated');
	vi.mocked(fsyncSync).mockImplementationOnce(() => {
		throw new Error('failed flush');
	});
	expect(() => updateRegistry(directory, (value) => ({ ...value }))).toThrow('I/O failed');
	expect(readFileSync(file)).toEqual(before);
	expect(readFileSync(orphan, 'utf8')).toBe('unrelated');
	expect(readdirSync(directory).sort()).toEqual(['.projects-abandoned.tmp', 'projects.json']);
});

it('rejects external replacement between snapshot and publication without losing bytes', () => {
	const { directory, file } = syntheticRegistry();
	initializeRegistry(directory);
	expect(() =>
		updateRegistry(directory, (value) => {
			writeFileSync(`${file}.other`, 'external replacement', { mode: 0o600 });
			renameSync(`${file}.other`, file);
			return { ...value };
		}),
	).toThrow('changed');
	expect(readFileSync(file, 'utf8')).toBe('external replacement');
	expect(readdirSync(directory)).toEqual(['projects.json']);
});
