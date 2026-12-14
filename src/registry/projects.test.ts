import { readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject, listProjects, showProject } from './projects.ts';
import { initializeRegistry } from './storage.ts';

it('pins canonical paths and defaults to read-only without rewriting equivalent registrations', () => {
	const { directory, file } = syntheticRegistry();
	const { policyPath, docsRoot, base } = syntheticProject();
	initializeRegistry(directory);
	const alias = join(base, 'alias');
	symlinkSync(policyPath, alias);
	expect(addProject(directory, { id: 'atlas', policyPath: alias })).toBe(true);
	const before = statSync(file);
	expect(addProject(directory, { id: 'atlas', policyPath, docsRoot })).toBe(false);
	expect(statSync(file).ino).toBe(before.ino);
	expect(before.mode & 0o777).toBe(0o600);
	expect(showProject(directory, 'atlas')).toEqual({
		project: { id: 'atlas', policyPath, docsRoot, readOnly: true },
		repositories: [],
	});
});

it('rejects implicit reassignment, escalation and duplicate policies without changing bytes', () => {
	const { directory, file } = syntheticRegistry();
	const { policyPath } = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath });
	const before = readFileSync(file);
	for (const input of [
		{ id: 'atlas', policyPath, readOnly: false },
		{ id: 'atlas', policyPath: other.policyPath },
		{ id: 'alias', policyPath },
		{ id: 'other', policyPath: other.policyPath, docsRoot: other.base },
	])
		expect(() => addProject(directory, input)).toThrow();
	expect(readFileSync(file)).toEqual(before);
});

it('lists and manages other projects while one policy is missing', () => {
	const { directory } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'meridian', policyPath: other.policyPath, readOnly: false });
	rmSync(other.policyPath);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	expect(listProjects(directory)).toEqual([
		{ id: 'atlas', count: 0, readOnly: true },
		{ id: 'meridian', count: 0, readOnly: false },
	]);
	expect(showProject(directory, 'meridian').project.policyPath).toBe(other.policyPath);
});
