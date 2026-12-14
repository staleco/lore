import { resolve } from 'node:path';
import { findProject, verifyProject } from './bindings.ts';
import { RegistryError } from './errors.ts';
import { repositoryPath, separate } from './paths.ts';
import { updateRegistry } from './storage.ts';
import type { Registry, Repository } from './types.ts';
import { MAX_REPOSITORIES } from './validation.ts';

function byPath(registry: Registry) {
	return new Map(registry.repositories.map((entry) => [entry.path, entry]));
}

/** A stored checkout may since have become an alias for a different checkout. */
function checkedMapping(mappings: ReadonlyMap<string, Repository>, repo: string, path: string) {
	const requested = resolve(repo);
	if (path !== requested && mappings.has(requested)) throw new RegistryError('redirected');
	return mappings.get(path);
}

/** Pin each spelling before locking. Recheck even aliases that collapse to the same mapping. */
export function prepareLinks(directory: string, projectId: string, repos: readonly string[]) {
	if (!repos.length) throw new RegistryError('repository');
	if (repos.length > MAX_REPOSITORIES) throw new RegistryError('capacity');
	const targets = repos.map((repo) => {
		const path = repositoryPath(repo);
		separate(directory, path);
		return { repo, path };
	});
	return (registry: Registry): Registry => {
		verifyProject(directory, findProject(registry, projectId));
		const mappings = byPath(registry);
		for (const { repo, path } of targets) {
			if (repositoryPath(repo) !== path) throw new RegistryError('conflict');
			const current = checkedMapping(mappings, repo, path);
			if (current && current.projectId !== projectId) throw new RegistryError('mapped');
			if (current) continue;
			if (mappings.size >= MAX_REPOSITORIES) throw new RegistryError('capacity');
			mappings.set(path, { path, projectId });
		}
		if (mappings.size === registry.repositories.length) return registry;
		return { ...registry, repositories: [...mappings.values()] };
	};
}

/** Link explicit existing directories in a single registry update. */
export function linkRepository(
	directory: string,
	projectId: string,
	repo: string | readonly string[],
) {
	const repos = typeof repo === 'string' ? [repo] : repo;
	return updateRegistry(directory, prepareLinks(directory, projectId, repos));
}

/** Never follow a replaced stored path to remove a different mapping. */
export function unlinkRepository(directory: string, repo: string) {
	return updateRegistry(directory, (registry) => {
		const current = checkedMapping(byPath(registry), repo, repositoryPath(repo, true));
		if (!current) return registry;
		return {
			...registry,
			repositories: registry.repositories.filter((entry) => entry !== current),
		};
	});
}
