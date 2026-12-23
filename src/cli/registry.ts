import { getDiscoveryMode, setDiscoveryMode } from '../registry/discovery.ts';
import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { listProjects, registerProject, removeProject, showProject } from '../registry/projects.ts';
import { linkRepository, unlinkRepository } from '../registry/repositories.ts';
import { type Capture, record, recordRegistration } from '../telemetry/events.ts';
import { runEdit } from './edit.ts';
import { runInit } from './init.ts';
import { formatJson, type Output } from './output.ts';
import { projectDetails, projectList } from './projects.ts';
import type { RegistryCommand } from './registryArguments.ts';

function register(
	directory: string,
	command: Extract<RegistryCommand, { action: 'add' }>,
	capture?: Capture,
) {
	const changes = registerProject(directory, command);
	recordRegistration(capture, changes);
	const changed = changes.registered || changes.linked;
	if (command.repositories.length) {
		return changed
			? `Project ${command.id} registered with all requested repositories.\n`
			: 'Project and requested repositories already registered.\n';
	}
	return changed ? `Registered project: ${command.id}\n` : 'Project already registered.\n';
}

function link(
	directory: string,
	command: Extract<RegistryCommand, { action: 'link' }>,
	capture?: Capture,
) {
	const changed = linkRepository(directory, command.id, command.repositories);
	if (changed) record(capture, { event: 'lore_repository_linked', interface: 'cli' });
	if (command.repositories.length > 1) {
		return changed
			? `Linked requested repositories to ${command.id}.\n`
			: 'Requested repositories already linked.\n';
	}
	return changed ? `Linked repository to ${command.id}.\n` : 'Repository already linked.\n';
}

function execute(
	directory: string,
	command: Exclude<RegistryCommand, { action: 'edit' | 'init' }>,
	capture?: Capture,
) {
	switch (command.action) {
		case 'discovery-get': {
			const discovery = getDiscoveryMode(directory);
			return command.json ? formatJson({ discovery }) : `Discovery: ${discovery}\n`;
		}
		case 'discovery-set':
			return `${
				setDiscoveryMode(directory, command.mode)
					? `Discovery preference set to ${command.mode}.`
					: `Discovery preference already ${command.mode}.`
			}\n`;
		case 'list': {
			const entries = listProjects(directory);
			return command.json
				? formatJson({
						projects: entries.map(({ id, readOnly, count }) => ({
							id,
							readOnly,
							repositoryCount: count,
						})),
					})
				: `${projectList(entries)}\n`;
		}
		case 'show': {
			const details = showProject(directory, command.id);
			return command.json
				? formatJson({
						id: details.project.id,
						policyPath: details.project.policyPath,
						docsRoot: details.project.docsRoot,
						readOnly: details.project.readOnly,
						repositories: details.repositories,
					})
				: `${projectDetails(details)}\n`;
		}
		case 'remove': {
			const changed = removeProject(directory, command.id, command.unlink);
			if (!changed) return 'Project already removed.\n';
			return command.unlink
				? `Removed project ${command.id} and any linked repositories.\n`
				: `Removed project: ${command.id}\n`;
		}
		case 'add':
			return register(directory, command, capture);
		case 'link':
			return link(directory, command, capture);
		case 'unlink':
			return `${
				unlinkRepository(directory, command.repo)
					? 'Repository unlinked.'
					: 'Repository already unlinked.'
			}\n`;
	}
}

/** Resolve storage only after parsing a management command. */
export function runRegistry(
	command: RegistryCommand,
	directory?: string,
	capture?: Capture,
): Output {
	if (command.action === 'edit') {
		return runEdit(directory !== undefined ? { directory } : {});
	}
	try {
		const storage = directory ?? registryDirectory();
		if (command.action === 'init') return runInit(storage, command.registryOnly);
		const stdout = execute(storage, command, capture);
		return { code: 0, stdout, stderr: '' };
	} catch (error) {
		return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
	}
}
