import { isAbsolute } from 'node:path';
import type { DiagnosticTarget } from '../diagnostics/types.ts';
import { flags, UsageError } from './options.ts';
import { projectId, registryArguments, type RegistryCommand } from './registryArguments.ts';

const OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	project: { type: 'string' },
	platform: { type: 'string' },
	'client-config': { type: 'string' },
	'client-status-stdin': { type: 'boolean' },
	server: { type: 'string' },
} as const;

export type Command =
	| { name: 'version' }
	| { name: 'help' }
	| { name: 'registry'; command: RegistryCommand }
	| { name: 'status' | 'doctor'; target: DiagnosticTarget };

function target(name: 'status' | 'doctor', args: string[]): DiagnosticTarget {
	const values = flags(args, OPTIONS);
	const { config, root, platform, server, project } = values;
	const file = values['client-config'];
	const stdin = values['client-status-stdin'] ?? false;
	for (const path of [config, root, file]) {
		if (path !== undefined && (!isAbsolute(path) || path.includes('\0'))) {
			throw new UsageError('Use absolute paths for --config, --root and --client-config.');
		}
	}
	if (project !== undefined && (name !== 'status' || config || root)) {
		throw new UsageError('Use --project with status only, without --config or --root.');
	}
	if (root && !config) throw new UsageError('--root requires --config.');
	if (platform !== undefined && platform !== 'opencode')
		throw new UsageError('Supported platform: opencode.');
	if (!platform && (file || stdin || server !== undefined)) {
		throw new UsageError('Client options require --platform opencode.');
	}
	if (server !== undefined && !server.trim())
		throw new UsageError('Provide a nonempty --server name.');
	return {
		...(project !== undefined
			? { project: projectId(project) }
			: config
				? { binding: { policyPath: config, ...(root && { docsRoot: root }) } }
				: {}),
		...(platform && {
			client: { platform, stdin, ...(file && { file }), ...(server && { server }) },
		}),
	};
}

/** Validate the entire command before any target or client discovery. */
export function parseCommand(argv: readonly string[]): Command {
	const [name, ...args] = argv;
	if (name === 'status' || name === 'doctor') return { name, target: target(name, args) };
	if (name === 'init' || name === 'project' || name === 'link' || name === 'unlink') {
		return { name: 'registry', command: registryArguments(name, args) };
	}
	if (!args.length && (name === 'version' || name === '--version')) return { name: 'version' };
	if (!args.length && (name === 'help' || name === '--help' || !argv.length))
		return { name: 'help' };
	throw new UsageError('Unknown command or unexpected arguments.');
}
