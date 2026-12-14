import { isAbsolute } from 'node:path';
import type { DiagnosticTarget } from '../diagnostics/types.ts';
import { validWorkspace } from '../projects/workspace.ts';
import { clientArguments, type ClientCommand } from './client.ts';
import { flags, UsageError } from './options.ts';
import { projectId, registryArguments, type RegistryCommand } from './registryArguments.ts';

const OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	project: { type: 'string' },
	workspace: { type: 'string' },
	platform: { type: 'string' },
	'client-config': { type: 'string' },
	'client-status-stdin': { type: 'boolean' },
	server: { type: 'string' },
} as const;

export type Command =
	| { name: 'version' }
	| { name: 'help' }
	| { name: 'client'; command: ClientCommand }
	| { name: 'registry'; command: RegistryCommand }
	| { name: 'status' | 'doctor'; target: DiagnosticTarget };

function diagnosticFlags(args: string[]) {
	return flags(args, OPTIONS);
}

function selection(
	name: 'status' | 'doctor',
	values: ReturnType<typeof diagnosticFlags>,
): DiagnosticTarget {
	const { config, root, project, workspace } = values;
	if (workspace !== undefined) {
		if (name !== 'status' || project !== undefined || config !== undefined || root !== undefined)
			throw new UsageError(
				'Use --workspace with status only, without --project, --config or --root.',
			);
		if (!validWorkspace(workspace))
			throw new UsageError('Supply an absolute workspace directory without .. or .git components.');
		return { workspace };
	}
	if (project !== undefined) {
		if (name !== 'status' || config !== undefined || root !== undefined)
			throw new UsageError('Use --project with status only, without --config or --root.');
		return { project: projectId(project) };
	}
	if (root && !config) throw new UsageError('--root requires --config.');
	return config ? { binding: { policyPath: config, ...(root && { docsRoot: root }) } } : {};
}

function target(name: 'status' | 'doctor', args: string[]): DiagnosticTarget {
	const values = diagnosticFlags(args);
	const { config, root, platform, server } = values;
	const file = values['client-config'];
	const stdin = values['client-status-stdin'] ?? false;
	for (const path of [config, root, file]) {
		if (path !== undefined && (!isAbsolute(path) || path.includes('\0'))) {
			throw new UsageError('Use absolute paths for --config, --root and --client-config.');
		}
	}
	if (platform !== undefined && platform !== 'opencode')
		throw new UsageError('Supported platform: opencode.');
	if (!platform && (file || stdin || server !== undefined)) {
		throw new UsageError('Client options require --platform opencode.');
	}
	if (server !== undefined && !server.trim())
		throw new UsageError('Provide a nonempty --server name.');
	return {
		...selection(name, values),
		...(platform && {
			client: { platform, stdin, ...(file && { file }), ...(server && { server }) },
		}),
	};
}

/** Validate the entire command before any target or client discovery. */
export function parseCommand(argv: readonly string[]): Command {
	const [name, ...args] = argv;
	if (name === 'status' || name === 'doctor') return { name, target: target(name, args) };
	if (name === 'install' || name === 'restore')
		return { name: 'client', command: clientArguments(name, args) };
	if (name === 'init' || name === 'project' || name === 'link' || name === 'unlink') {
		return { name: 'registry', command: registryArguments(name, args) };
	}
	if (!args.length && (name === 'version' || name === '--version')) return { name: 'version' };
	if (!args.length && (name === 'help' || name === '--help' || !argv.length))
		return { name: 'help' };
	throw new UsageError('Unknown command or unexpected arguments.');
}
