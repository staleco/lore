import { chmodSync, statSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { getDiscoveryMode, setDiscoveryMode } from './discovery.ts';
import { addProject, showProject } from './projects.ts';
import { initializeRegistry, readRegistry } from './storage.ts';

it('defaults to explicit and toggles assisted discovery atomically while preserving projects', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, repositories: [atlas.base] });

	expect(getDiscoveryMode(directory)).toBe('explicit');
	const beforeNoop = statSync(file).ino;
	expect(setDiscoveryMode(directory, 'explicit')).toBe(false);
	expect(statSync(file).ino).toBe(beforeNoop);

	expect(setDiscoveryMode(directory, 'assisted')).toBe(true);
	expect(getDiscoveryMode(directory)).toBe('assisted');
	expect(readRegistry(directory).discovery).toBe('assisted');
	expect(statSync(file).mode & 0o777).toBe(0o600);
	expect(showProject(directory, 'atlas').repositories).toEqual([atlas.base]);

	const beforeSecondNoop = statSync(file).ino;
	expect(setDiscoveryMode(directory, 'assisted')).toBe(false);
	expect(statSync(file).ino).toBe(beforeSecondNoop);

	expect(setDiscoveryMode(directory, 'explicit')).toBe(true);
	expect(getDiscoveryMode(directory)).toBe('explicit');
	expect(showProject(directory, 'atlas').repositories).toEqual([atlas.base]);
});

it('reads legacy registries without a discovery field as explicit and writes the field on set', () => {
	const { directory, file } = syntheticRegistry();
	initializeRegistry(directory);
	writeFileSync(
		file,
		`${JSON.stringify({ schemaVersion: 1, projects: [], repositories: [] }, null, 2)}\n`,
	);
	chmodSync(file, 0o600);

	expect(readRegistry(directory).discovery).toBeUndefined();
	expect(getDiscoveryMode(directory)).toBe('explicit');
	expect(setDiscoveryMode(directory, 'explicit')).toBe(true);
	expect(readRegistry(directory).discovery).toBe('explicit');
});

it('fails cleanly when the registry is missing', () => {
	const { directory } = syntheticRegistry();
	expect(() => getDiscoveryMode(directory)).toThrow('lore init --registry-only');
	expect(() => setDiscoveryMode(directory, 'assisted')).toThrow('lore init --registry-only');
});
