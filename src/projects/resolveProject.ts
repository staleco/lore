import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { readRegistry } from '../registry/storage.ts';
import type { PolicyBinding } from './verifyBinding.ts';
import { selectWorkspace } from './workspace.ts';

export type ProjectSelector = PolicyBinding | { readonly workspace: string };

/** Pin one developer snapshot. Recheck directory ownership after any wait for client input. */
export function resolveProject(directory: string, workspace: string) {
	const registry = readRegistry(directory);
	const selected = selectWorkspace(workspace, registry.repositories);
	const project = findProject(registry, selected.id);
	function bind(readOnly = true) {
		const result = bindRegisteredProject(directory, project, readOnly);
		selected.recheck();
		return { ...result, project, workspace: selected.canonical };
	}
	return { project, bind, verify: () => bind().target };
}
