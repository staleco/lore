import type { PolicyBinding } from '../projects/verifyBinding.ts';
import { canonicalBinding, findProject } from './bindings.ts';
import { RegistryError } from './errors.ts';
import { prepareLinks } from './repositories.ts';
import { readRegistry, updateRegistry } from './storage.ts';
import type { Project, Registry } from './types.ts';
import { validId } from './validation.ts';

interface Registration extends PolicyBinding {
	readonly id: string;
	readonly readOnly?: boolean;
	readonly repositories?: readonly string[];
}

/** Repeated registration cannot change an existing grant or give one policy a second ID. */
function register(registry: Registry, project: Project): Registry {
	const current = registry.projects.find(
		(entry) => entry.id === project.id || entry.policyPath === project.policyPath,
	);
	if (!current) return { ...registry, projects: [...registry.projects, project] };
	if (
		current.id !== project.id ||
		current.policyPath !== project.policyPath ||
		current.docsRoot !== project.docsRoot ||
		current.readOnly !== project.readOnly
	)
		throw new RegistryError('duplicate');
	return registry;
}

/** Publish the project and any explicit links together, or leave the old snapshot intact. */
export function addProject(directory: string, input: Registration) {
	const { registered, linked } = registerProject(directory, input);
	return registered || linked;
}

/** Distinguish new projects from additional links using the same locked snapshot. */
export function registerProject(directory: string, input: Registration) {
	const { id, readOnly = true } = input;
	if (!validId(id) || typeof readOnly !== 'boolean') throw new RegistryError('invalid');
	const { policyPath, docsRoot } = canonicalBinding(directory, input);
	const link = input.repositories?.length
		? prepareLinks(directory, id, input.repositories)
		: undefined;
	let registered = false;
	let linked = false;
	updateRegistry(directory, (registry) => {
		const next = register(registry, { id, policyPath, docsRoot, readOnly });
		const result = link ? link(next) : next;
		registered = next !== registry;
		linked = result !== next;
		return result;
	});
	return { registered, linked };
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

/** Remove one project without touching its files; linked repositories require explicit --unlink. */
export function removeProject(directory: string, id: string, unlink = false) {
	if (!validId(id)) throw new RegistryError('invalid');
	return updateRegistry(directory, (registry) => {
		if (!registry.projects.some((entry) => entry.id === id)) return registry;
		const hasLinks = registry.repositories.some((entry) => entry.projectId === id);
		if (hasLinks && !unlink) throw new RegistryError('linked');
		return {
			...registry,
			projects: registry.projects.filter((entry) => entry.id !== id),
			repositories: hasLinks
				? registry.repositories.filter((entry) => entry.projectId !== id)
				: registry.repositories,
		};
	});
}
