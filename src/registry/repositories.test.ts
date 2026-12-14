import { mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { addProject, listProjects, showProject } from './projects.ts';
import { linkRepository, unlinkRepository } from './repositories.ts';
import { initializeRegistry, readRegistry } from './storage.ts';

function setup() {
	const registry = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(registry.directory);
	addProject(registry.directory, { id: 'atlas', policyPath: atlas.policyPath });
	addProject(registry.directory, { id: 'meridian', policyPath: other.policyPath });
	return { ...registry, atlas, other };
}

it.each([{}, { discovery: 'explicit' }, { discovery: 'assisted' }])(
	'preserves discovery settings through registry changes without granting access: %j',
	(settings) => {
		const { directory, file } = syntheticRegistry();
		const { policyPath, base } = syntheticProject();
		initializeRegistry(directory);
		const initial = { schemaVersion: 1, ...settings, projects: [], repositories: [] };
		const bytes = JSON.stringify(initial);
		writeFileSync(file, bytes);
		expect(initializeRegistry(directory)).toBe(false);
		expect(readFileSync(file, 'utf8')).toBe(bytes);
		addProject(directory, { id: 'atlas', policyPath });
		expect(() => resolveProject(directory, base)).toThrow('No project linked');
		linkRepository(directory, 'atlas', base);
		expect(resolveProject(directory, base).project.id).toBe('atlas');
		unlinkRepository(directory, base);
		expect(() => resolveProject(directory, base)).toThrow('No project linked');
		const { projects, ...remaining } = readRegistry(directory);
		expect(projects).toHaveLength(1);
		expect(remaining).toStrictEqual({ schemaVersion: 1, ...settings, repositories: [] });
	},
);

it('collapses aliases and refuses conflicts even when a different spelling is supplied', () => {
	const { directory, file, home, atlas } = setup();
	const alias = join(home, 'alias');
	symlinkSync(atlas.base, alias);
	expect(linkRepository(directory, 'atlas', alias)).toBe(true);
	const before = readFileSync(file);
	expect(linkRepository(directory, 'atlas', atlas.base)).toBe(false);
	expect(() => linkRepository(directory, 'meridian', alias)).toThrow('already linked');
	expect(() => linkRepository(directory, 'atlas', home)).toThrow('outside repositories');
	expect(() => linkRepository(directory, 'atlas', join(home, 'missing'))).toThrow('existing');
	expect(readFileSync(file)).toEqual(before);
	expect(unlinkRepository(directory, alias)).toBe(true);
	expect(unlinkRepository(directory, alias)).toBe(false);
});

it('keeps distinct worktree directories and removes only the exact missing mapping', () => {
	const { directory, home, atlas } = setup();
	const worktree = join(home, 'worktree');
	mkdirSync(worktree);
	linkRepository(directory, 'atlas', atlas.base);
	linkRepository(directory, 'atlas', worktree);
	expect(listProjects(directory)[0]?.count).toBe(2);
	rmSync(worktree, { recursive: true });
	rmSync(atlas.policyPath);
	expect(() => linkRepository(directory, 'atlas', atlas.base)).toThrow('Missing policy');
	expect(unlinkRepository(directory, worktree)).toBe(true);
	expect(showProject(directory, 'atlas').repositories).toEqual([atlas.base]);
});

it('refuses ambiguous retries when a stored path now points to another mapping', () => {
	const { directory, file, atlas, other, home } = setup();
	const repo = join(home, 'repo');
	mkdirSync(repo);
	linkRepository(directory, 'atlas', repo);
	linkRepository(directory, 'meridian', other.base);
	renameSync(repo, join(home, 'moved'));
	symlinkSync(other.base, repo);
	const before = readFileSync(file);
	expect(() => linkRepository(directory, 'meridian', repo)).toThrow('resolves elsewhere');
	for (const spelling of [repo, `${repo}/`, `${repo}/.`]) {
		expect(() => unlinkRepository(directory, spelling)).toThrow('resolves elsewhere');
	}
	expect(readFileSync(file)).toEqual(before);
	rmSync(repo);
	expect(unlinkRepository(directory, repo)).toBe(true);
	expect(unlinkRepository(directory, repo)).toBe(false);
	expect(showProject(directory, 'atlas').repositories).toEqual([]);
	expect(showProject(directory, 'meridian').repositories).toEqual([other.base]);
	expect(readFileSync(atlas.policyPath, 'utf8')).toBe(JSON.stringify(atlas.policy));
});
