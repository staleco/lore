import { resolve } from 'node:path';
import { findProject, verifyProject } from './bindings.ts';
import { RegistryError } from './errors.ts';
import { repositoryPath, separate } from './paths.ts';
import { updateRegistry } from './storage.ts';
import type { Registry } from './types.ts';

/** A stored checkout may since have become an alias for a different checkout. */
function checkedMapping(registry: Registry, repo: string, path: string) {
	const requested = resolve(repo);
	if (path !== requested && registry.repositories.some((entry) => entry.path === requested)) {
		throw new RegistryError('redirected');
	}
	return registry.repositories.find((entry) => entry.path === path);
}

/** Register only an explicit existing directory. No workspace discovery or Git operations. */
export function linkRepository(directory: string, projectId: string, repo: string) {
	const path = repositoryPath(repo);
	separate(directory, path);
	return updateRegistry(directory, (registry) => {
		verifyProject(directory, findProject(registry, projectId));
		if (repositoryPath(repo) !== path) throw new RegistryError('conflict');
		const current = checkedMapping(registry, repo, path);
		if (current && current.projectId !== projectId) throw new RegistryError('mapped');
		if (current) return registry;
		return { ...registry, repositories: [...registry.repositories, { path, projectId }] };
	});
}

/** Never follow a replaced stored path to remove a different mapping. */
export function unlinkRepository(directory: string, repo: string) {
	return updateRegistry(directory, (registry) => {
		const current = checkedMapping(registry, repo, repositoryPath(repo, true));
		if (!current) return registry;
		return {
			...registry,
			repositories: registry.repositories.filter((entry) => entry !== current),
		};
	});
}
