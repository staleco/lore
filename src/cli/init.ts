import { buildStarterPolicy } from '../policy/starter.ts';
import { prepareScaffold } from '../projects/scaffold.ts';
import { RegistryError } from '../registry/errors.ts';
import { initializeRegistry, readRegistry } from '../registry/storage.ts';
import { formatJson, type Output } from './output.ts';

function failure(message: string): Output {
	return { code: 1, stdout: '', stderr: `${message}\n` };
}

function projectFailure() {
	return failure(
		'Cannot initialize project. Check lore.config.json, docs/, links and directory permissions before retrying.',
	);
}

/** The current directory is a creation target only. Registration always requires project add. */
export function runInit(directory: string, registryOnly: boolean, cwd?: string): Output {
	try {
		const project = registryOnly ? undefined : prepareScaffold(cwd ?? process.cwd(), directory);
		const created = initializeRegistry(directory);
		const registry = created ? 'Registry initialized.' : 'Registry already initialized.';
		if (!project) return { code: 0, stdout: `${registry}\n`, stderr: '' };

		const projects = created ? [] : readRegistry(directory).projects;
		const registered = projects.find((entry) => entry.policyPath === project.file);
		if (registered && project.createPolicy) {
			return failure('Restore the missing registered lore.config.json before retrying.');
		}
		if (project.createDocs && projects.some((entry) => entry.docsRoot === project.docs)) {
			return failure('Restore the missing registered docs/ directory before retrying.');
		}
		try {
			project.create(Buffer.from(formatJson(buildStarterPolicy())));
		} catch {
			return projectFailure();
		}
		const lines = [
			registry,
			project.createPolicy ? 'Created lore.config.json.' : 'Kept existing lore.config.json.',
		];
		if (project.docs) lines.push(project.createDocs ? 'Created docs/.' : 'Kept existing docs/.');
		lines.push('', 'Next: lore policy check --config "$PWD/lore.config.json"');
		if (!registered)
			lines.push('Then: lore project add ID --config "$PWD/lore.config.json" --repo "$PWD"');
		return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
	} catch (error) {
		return error instanceof RegistryError ? failure(error.message) : projectFailure();
	}
}
