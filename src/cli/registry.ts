import { getDiscoveryMode, setDiscoveryMode } from '../registry/discovery.ts';
import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { addProject, listProjects, removeProject, showProject } from '../registry/projects.ts';
import { linkRepository, unlinkRepository } from '../registry/repositories.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { runEdit } from './edit.ts';
import type { Output } from './output.ts';
import { projectDetails, projectList } from './projects.ts';
import type { RegistryCommand } from './registryArguments.ts';

function execute(directory: string, command: Exclude<RegistryCommand, { action: 'edit' }>) {
	switch (command.action) {
		case 'init':
			return initializeRegistry(directory)
				? 'Registry initialized.'
				: 'Registry already initialized.';
		case 'discovery-get':
			return `Discovery: ${getDiscoveryMode(directory)}`;
		case 'discovery-set':
			return setDiscoveryMode(directory, command.mode)
				? `Discovery preference set to ${command.mode}.`
				: `Discovery preference already ${command.mode}.`;
		case 'list':
			return projectList(listProjects(directory));
		case 'show':
			return projectDetails(showProject(directory, command.id));
		case 'remove': {
			const changed = removeProject(directory, command.id, command.unlink);
			if (!changed) return 'Project already removed.';
			return command.unlink
				? `Removed project ${command.id} and any linked repositories.`
				: `Removed project: ${command.id}`;
		}
		case 'add': {
			const changed = addProject(directory, command);
			if (command.repositories.length)
				return changed
					? `Project ${command.id} registered with all requested repositories.`
					: 'Project and requested repositories already registered.';
			return changed ? `Registered project: ${command.id}` : 'Project already registered.';
		}
		case 'link': {
			const changed = linkRepository(directory, command.id, command.repositories);
			if (command.repositories.length > 1)
				return changed
					? `Linked requested repositories to ${command.id}.`
					: 'Requested repositories already linked.';
			return changed ? `Linked repository to ${command.id}.` : 'Repository already linked.';
		}
		case 'unlink':
			return unlinkRepository(directory, command.repo)
				? 'Repository unlinked.'
				: 'Repository already unlinked.';
	}
}

/** Resolve storage only after parsing a management command. */
export function runRegistry(command: RegistryCommand, directory?: string): Output {
	if (command.action === 'edit') {
		return runEdit(directory !== undefined ? { directory } : {});
	}
	try {
		const message = execute(directory ?? registryDirectory(), command);
		return { code: 0, stdout: `${message}\n`, stderr: '' };
	} catch (error) {
		return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
	}
}
