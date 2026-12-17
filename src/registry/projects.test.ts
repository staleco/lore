import { existsSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { addProject, listProjects, removeProject, showProject } from './projects.ts';
import { initializeRegistry, readRegistry, updateRegistry } from './storage.ts';

it('registers unique checkouts together and adds only missing links on a later request', () => {
	const { directory, file, home } = syntheticRegistry();
	const atlas = syntheticProject();
	const dashboard = syntheticProject('Meridian');
	const alias = join(home, 'dashboard');
	symlinkSync(dashboard.base, alias);
	initializeRegistry(directory);
	updateRegistry(directory, (registry) => ({ ...registry, discovery: 'assisted' }));
	const project = { id: 'atlas', policyPath: atlas.policyPath };
	const repositories = [dashboard.base, alias, dashboard.base];
	expect(addProject(directory, { ...project, repositories })).toBe(true);
	expect(showProject(directory, 'atlas').repositories).toEqual([dashboard.base]);
	expect(addProject(directory, { ...project, repositories: [atlas.base] })).toBe(true);
	const before = statSync(file).ino;
	expect(addProject(directory, { ...project, repositories: [alias, atlas.base] })).toBe(false);
	expect(statSync(file).ino).toBe(before);
	expect(readRegistry(directory).discovery).toBe('assisted');
	expect(listProjects(directory)).toEqual([{ id: 'atlas', count: 2, readOnly: true }]);
	for (const checkout of [atlas.base, dashboard.base]) {
		const selected = resolveProject(directory, checkout);
		expect(selected.verify().docsRoot).toBe(atlas.docsRoot);
		expect(() => selected.bind(false)).toThrow('registered read-only');
	}
});

it('rejects the whole registration on a missing or claimed path and permits a corrected retry', () => {
	const { directory, file, home } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'other', policyPath: other.policyPath, repositories: [other.base] });
	const before = readFileSync(file);
	const original = statSync(file).ino;
	const project = { id: 'atlas', policyPath: atlas.policyPath, readOnly: false };
	for (const path of [join(home, 'missing'), other.base, home]) {
		expect(() => addProject(directory, { ...project, repositories: [atlas.base, path] })).toThrow();
		expect(statSync(file).ino).toBe(original);
		expect(readFileSync(file)).toEqual(before);
	}
	expect(addProject(directory, { ...project, repositories: [atlas.base] })).toBe(true);
	expect(resolveProject(directory, atlas.base).bind(false).session.readOnly).toBe(false);
	expect(resolveProject(directory, other.base).project.id).toBe('other');
});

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
		{ id: 'atlas', policyPath, readOnly: false, repositories: [other.base] },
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

it('removes an unlinked project idempotently without touching project files', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	addProject(directory, {
		id: 'meridian',
		policyPath: meridian.policyPath,
		repositories: [meridian.base],
	});
	expect(removeProject(directory, 'atlas')).toBe(true);
	expect(listProjects(directory)).toEqual([{ id: 'meridian', count: 1, readOnly: true }]);
	expect(existsSync(atlas.policyPath)).toBe(true);
	expect(existsSync(atlas.docsRoot)).toBe(true);
	const before = statSync(file).ino;
	expect(removeProject(directory, 'atlas')).toBe(false);
	expect(statSync(file).ino).toBe(before);
});

it('refuses removing a linked project unless --unlink is supplied, then removes both atomically', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	const dashboard = syntheticProject('Meridian');
	const meridian = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, {
		id: 'atlas',
		policyPath: atlas.policyPath,
		repositories: [atlas.base, dashboard.base],
	});
	addProject(directory, {
		id: 'meridian',
		policyPath: meridian.policyPath,
		repositories: [meridian.base],
	});
	const before = readFileSync(file);
	const original = statSync(file).ino;
	expect(() => removeProject(directory, 'atlas')).toThrow('--unlink');
	expect(statSync(file).ino).toBe(original);
	expect(readFileSync(file)).toEqual(before);
	expect(removeProject(directory, 'atlas', true)).toBe(true);
	expect(listProjects(directory)).toEqual([{ id: 'meridian', count: 1, readOnly: true }]);
	expect(readRegistry(directory).repositories).toEqual([
		{ path: meridian.base, projectId: 'meridian' },
	]);
	expect(existsSync(atlas.policyPath)).toBe(true);
	expect(existsSync(dashboard.base)).toBe(true);
});

it('removes a project even after its policy and linked checkouts are deleted', () => {
	const { directory } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, {
		id: 'atlas',
		policyPath: atlas.policyPath,
		repositories: [atlas.base],
	});
	rmSync(atlas.base, { recursive: true, force: true });
	expect(removeProject(directory, 'atlas', true)).toBe(true);
	expect(listProjects(directory)).toEqual([]);
});
