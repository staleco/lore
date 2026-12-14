import { realpathSync } from 'node:fs';
import { checkSession, type PolicyBinding } from '../projects/verifyBinding.ts';
import { RegistryError } from './errors.ts';
import { separate } from './paths.ts';
import { readRegistry } from './storage.ts';
import type { Project, Registry } from './types.ts';

export function findProject(registry: Registry, id: string): Project {
	const entry = registry.projects.find((project) => project.id === id);
	if (!entry) throw new RegistryError('unknown');
	return entry;
}

/** Capture both canonical paths on registration, even without an explicit root assertion. */
function checkedBinding(directory: string, binding: PolicyBinding, readOnly: boolean) {
	const checked = checkSession(binding, readOnly);
	if (checked.state !== 'verified') throw new RegistryError(checked.state);
	separate(directory, checked.target.docsRoot);
	separate(directory, checked.target.policyPath);
	return checked;
}

export function canonicalBinding(directory: string, binding: PolicyBinding) {
	return checkedBinding(directory, binding, true).target;
}

function checkStoredPath(path: string, problem: 'missing policy' | 'unavailable root') {
	let current: string;
	try {
		current = realpathSync.native(path);
	} catch {
		throw new RegistryError(problem);
	}
	if (current !== path) throw new RegistryError('redirected');
}

/** A stored canonical path that later becomes an alias must not redirect a named binding. */
export function bindRegisteredProject(directory: string, project: Project, readOnly: boolean) {
	if (!readOnly && project.readOnly) throw new RegistryError('restricted');
	checkStoredPath(project.policyPath, 'missing policy');
	checkStoredPath(project.docsRoot, 'unavailable root');
	const { target, session } = checkedBinding(directory, project, readOnly);
	if (target.policyPath !== project.policyPath || target.docsRoot !== project.docsRoot) {
		throw new RegistryError('redirected');
	}
	return { target, session };
}

export function verifyProject(directory: string, project: Project) {
	return bindRegisteredProject(directory, project, true).target;
}

/** Pin one immutable record for comparison, then verify it immediately before probing. */
export function resolveRegisteredBinding(directory: string, id: string) {
	const project = findProject(readRegistry(directory), id);
	return { project, verify: () => verifyProject(directory, project) };
}
