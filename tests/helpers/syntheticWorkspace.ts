import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addProject } from '../../src/registry/projects.ts';
import { linkRepository } from '../../src/registry/repositories.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { syntheticProject } from './syntheticProject.ts';
import { syntheticRegistry } from './syntheticRegistry.ts';

/** Independent policy trees and linked checkouts. Marker contents never refer to a real repository. */
export function syntheticWorkspace() {
	const registry = syntheticRegistry();
	const { directory, home } = registry;
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	const app = join(home, 'app');
	const nested = join(app, 'src', 'lib');
	const tree = join(home, 'app-other');
	mkdirSync(nested, { recursive: true });
	mkdirSync(join(app, '.git'));
	mkdirSync(tree);
	writeFileSync(join(tree, '.git'), 'gitdir: ../app/.git/worktrees/other\n');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, readOnly: false });
	addProject(directory, { id: 'meridian', policyPath: meridian.policyPath });
	linkRepository(directory, 'atlas', app);
	linkRepository(directory, 'meridian', tree);
	return { ...registry, atlas, meridian, app, nested, tree };
}
