import type { PolicyBinding } from '../projects/verifyBinding.ts';
import { canonicalBinding, findProject } from './bindings.ts';
import { RegistryError } from './errors.ts';
import { readRegistry, updateRegistry } from './storage.ts';
import { validId } from './validation.ts';

interface Registration extends PolicyBinding {
	readonly id: string;
	readonly readOnly?: boolean;
}

/** Repeated registration cannot change an existing grant or give one policy a second ID. */
export function addProject(directory: string, input: Registration) {
	const { id, readOnly = true } = input;
	if (!validId(id) || typeof readOnly !== 'boolean') throw new RegistryError('invalid');
	const { policyPath, docsRoot } = canonicalBinding(directory, input);
	return updateRegistry(directory, (registry) => {
		const current = registry.projects.find(
			(entry) => entry.id === id || entry.policyPath === policyPath,
		);
		if (current) {
			if (
				current.id === id &&
				current.policyPath === policyPath &&
				current.docsRoot === docsRoot &&
				current.readOnly === readOnly
			)
				return registry;
			throw new RegistryError('duplicate');
		}
		const project = { id, policyPath, docsRoot, readOnly };
		return { ...registry, projects: [...registry.projects, project] };
	});
}

/** List stored summaries even when a policy, documentation tree or repository has moved. */
export function listProjects(directory: string) {
	const { projects, repositories } = readRegistry(directory);
	const counts = new Map<string, number>();
	for (const { projectId } of repositories) counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
	return projects.map(({ id, readOnly }) => ({ id, readOnly, count: counts.get(id) ?? 0 }));
}

/** Only explicit inspection returns local paths, scoped to the requested ID. */
export function showProject(directory: string, id: string) {
	const registry = readRegistry(directory);
	const project = findProject(registry, id);
	const repositories = registry.repositories
		.filter((entry) => entry.projectId === id)
		.map((entry) => entry.path);
	return { project, repositories };
}
