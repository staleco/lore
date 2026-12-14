import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { addProject, listProjects, showProject } from '../registry/projects.ts';
import { linkRepository, unlinkRepository } from '../registry/repositories.ts';
import { initializeRegistry } from '../registry/storage.ts';
import type { Output } from './output.ts';
import { projectDetails, projectList } from './projects.ts';
import type { RegistryCommand } from './registryArguments.ts';

function execute(directory: string, command: RegistryCommand) {
	switch (command.action) {
		case 'init':
			return initializeRegistry(directory)
				? 'Registry initialized.'
				: 'Registry already initialized.';
		case 'list':
			return projectList(listProjects(directory));
		case 'show':
			return projectDetails(showProject(directory, command.id));
		case 'add':
			return addProject(directory, command)
				? `Registered project: ${command.id}`
				: 'Project already registered.';
		case 'link':
			return linkRepository(directory, command.id, command.repo)
				? `Linked repository to ${command.id}.`
				: 'Repository already linked.';
		case 'unlink':
			return unlinkRepository(directory, command.repo)
				? 'Repository unlinked.'
				: 'Repository already unlinked.';
	}
}

/** Resolve storage only after parsing a management command. */
export function runRegistry(command: RegistryCommand, directory?: string): Output {
	try {
		const message = execute(directory ?? registryDirectory(), command);
		return { code: 0, stdout: `${message}\n`, stderr: '' };
	} catch (error) {
		return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
	}
}
