import { isAbsolute } from 'node:path';
import type { ClientTarget, DiagnosticTarget } from '../diagnostics/types.ts';
import { isVisibleName } from '../filesystem/paths.ts';
import { validWorkspace } from '../projects/workspace.ts';
import { clientArguments, type ClientCommand } from './client.ts';
import type { DocumentCommand } from './documents.ts';
import { flags, UsageError } from './options.ts';
import { projectId, registryArguments, type RegistryCommand } from './registryArguments.ts';

const OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	project: { type: 'string' },
	workspace: { type: 'string' },
	platform: { type: 'string' },
	'client-config': { type: 'string' },
	'client-registration-stdin': { type: 'boolean' },
	'client-status-stdin': { type: 'boolean' },
	server: { type: 'string' },
} as const;

export type Command =
	| { name: 'version' }
	| { name: 'help' }
	| { name: 'client'; command: ClientCommand }
	| { name: 'document'; command: DocumentCommand }
	| { name: 'registry'; command: RegistryCommand }
	| { name: 'status' | 'doctor'; target: DiagnosticTarget };

function diagnosticFlags(args: string[]) {
	return flags(args, OPTIONS);
}

function workspacePath(path?: string) {
	if (!path || !validWorkspace(path))
		throw new UsageError('Supply an absolute --workspace directory without .. or .git components.');
	return path;
}

function documentArguments(action: 'search' | 'read', args: string[]): DocumentCommand {
	const [value, ...options] = args;
	if (!value?.trim() || value.startsWith('-'))
		throw new UsageError('Supply a search query or document path before --workspace.');
	const workspace = workspacePath(flags(options, { workspace: OPTIONS.workspace }).workspace);
	if (action === 'search') return { action, workspace, query: value };
	if (!value.split('/').every(isVisibleName))
		throw new UsageError('Use a document path relative to the documentation root.');
	return { action, workspace, path: value };
}

function selection(
	name: 'status' | 'doctor',
	values: ReturnType<typeof diagnosticFlags>,
): DiagnosticTarget {
	const { config, root, project, workspace } = values;
	if (workspace !== undefined) {
		if (name !== 'status' || project !== undefined || config !== undefined || root !== undefined)
			throw new UsageError(
				'For diagnostics, use --workspace with status only, without --project, --config or --root.',
			);
		return { workspace: workspacePath(workspace) };
	}
	if (project !== undefined) {
		if (name !== 'status' || config !== undefined || root !== undefined)
			throw new UsageError('Use --project with status only, without --config or --root.');
		return { project: projectId(project) };
	}
	if (root && !config) throw new UsageError('--root requires --config.');
	return config ? { binding: { policyPath: config, ...(root && { docsRoot: root }) } } : {};
}

function clientTarget(values: ReturnType<typeof diagnosticFlags>): ClientTarget | undefined {
	const { platform, server } = values;
	const file = values['client-config'];
	const stdin = values['client-status-stdin'] ?? false;
	const registration = values['client-registration-stdin'];
	if (server !== undefined && !server.trim())
		throw new UsageError('Provide a nonempty --server name.');
	if (platform === 'codex') {
		if (!registration || file !== undefined || stdin)
			throw new UsageError(
				'Use --platform codex with --client-registration-stdin and optionally --server.',
			);
		return { platform, ...(server && { server }) };
	}
	if (registration) throw new UsageError('--client-registration-stdin requires --platform codex.');
	if (platform === 'antigravity' || platform === 'cursor' || platform === 'vscode') {
		if (!file || stdin)
			throw new UsageError(
				`Use --platform ${platform} with --client-config PATH and optionally --server.`,
			);
		return { platform, file, ...(server && { server }) };
	}
	if (platform === 'claude-code') {
		if (!file) throw new UsageError('Use --platform claude-code with --client-config PATH.');
		return { platform, file, stdin, ...(server && { server }) };
	}
	if (platform === 'opencode')
		return { platform, stdin, ...(file && { file }), ...(server && { server }) };
	if (platform !== undefined || file !== undefined || stdin || server !== undefined)
		throw new UsageError(
			'Choose --platform opencode, codex, claude-code, antigravity, cursor or vscode.',
		);
}

function target(name: 'status' | 'doctor', args: string[]): DiagnosticTarget {
	const values = diagnosticFlags(args);
	for (const path of [values.config, values.root, values['client-config']]) {
		if (path !== undefined && (!isAbsolute(path) || path.includes('\0'))) {
			throw new UsageError('Use absolute paths for --config, --root and --client-config.');
		}
	}
	const client = clientTarget(values);
	return { ...selection(name, values), ...(client && { client }) };
}

/** Validate the entire command before any target or client discovery. */
export function parseCommand(argv: readonly string[]): Command {
	const [name, ...args] = argv;
	if (name === 'status' || name === 'doctor') return { name, target: target(name, args) };
	if (name === 'search' || name === 'read')
		return { name: 'document', command: documentArguments(name, args) };
	if (name === 'install' || name === 'restore')
		return { name: 'client', command: clientArguments(name, args) };
	if (
		name === 'init' ||
		name === 'edit' ||
		name === 'project' ||
		name === 'link' ||
		name === 'unlink'
	) {
		return { name: 'registry', command: registryArguments(name, args) };
	}
	if (!args.length && (name === 'version' || name === '--version')) return { name: 'version' };
	if (!args.length && (name === 'help' || name === '--help' || !argv.length))
		return { name: 'help' };
	throw new UsageError('Unknown command or unexpected arguments.');
}
