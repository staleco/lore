import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { openDirectory } from './location.ts';
import { withWriter } from './lock.ts';
import { initializeRegistry, readRegistry } from './storage.ts';

it('rejects a competing writer while allowing readers of the last published state', () => {
	const { directory, lock } = syntheticRegistry();
	initializeRegistry(directory);
	withWriter(openDirectory(directory), () => {
		expect(() => initializeRegistry(directory)).toThrow('locked');
		expect(readRegistry(directory).projects).toEqual([]);
	});
	expect(existsSync(lock)).toBe(false);
});

it('leaves a replaced or abandoned lock for explicit recovery', () => {
	const { directory, lock } = syntheticRegistry();
	const location = openDirectory(directory, true);
	expect(() =>
		withWriter(location, (check) => {
			renameSync(lock, `${lock}.previous`);
			writeFileSync(lock, 'another owner');
			check();
		}),
	).toThrow('changed');
	expect(() => initializeRegistry(directory)).toThrow('locked');
	expect(readFileSync(lock, 'utf8')).toBe('another owner');
});
