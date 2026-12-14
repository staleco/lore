import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject } from '../registry/projects.ts';
import { linkRepository } from '../registry/repositories.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { runRegistry } from './registry.ts';

it('restricts stored path output to the explicitly selected project', () => {
	const { directory } = syntheticRegistry();
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	addProject(directory, { id: 'meridian', policyPath: meridian.policyPath });
	linkRepository(directory, 'atlas', atlas.base);
	const summary = runRegistry({ action: 'list' }, directory);
	expect(summary.stdout).toMatch(/atlas\s+read-only\s+1/);
	expect(summary.stdout).not.toContain(atlas.base);
	const details = runRegistry({ action: 'show', id: 'atlas' }, directory);
	expect(details.stdout).toContain(atlas.docsRoot);
	expect(details.stdout).toContain(atlas.policyPath);
	expect(details.stdout).not.toContain(meridian.base);
});
