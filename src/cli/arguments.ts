import { isAbsolute } from 'node:path';
import type { ClientTarget, DiagnosticTarget } from '../diagnostics/types.ts';
import { clientArguments, type ClientCommand } from './client.ts';
import { completionArguments, type CompletionCommand } from './completion.ts';
import { discoverArguments, type DiscoverCommand } from './discover.ts';
import { type DocsCommand, docsArguments } from './docsCheck.ts';
import { documentArguments, workspacePath, type DocumentCommand } from './documentArguments.ts';
import { helpTopic } from './help.ts';
import type { HelpTopic } from './helpTopics.ts';
import { flags, UsageError } from './options.ts';
import { type PolicyCommand, policyArguments } from './policy.ts';
import { projectId, registryArguments, type RegistryCommand } from './registryArguments.ts';
import { skillArguments, type SkillCommand } from './skill.ts';
import { telemetryArguments, type TelemetryAction } from './telemetry.ts';
import { tuiArguments, type TuiCommand } from './tuiArguments.ts';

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
	json: { type: 'boolean' },
} as const;

export type Command =
	| { name: 'version'; json?: true }
	| { name: 'help'; topic?: HelpTopic }
	| { name: 'completion'; command: CompletionCommand }
	| { name: 'client'; command: ClientCommand }
	| { name: 'document'; command: DocumentCommand }
	| { name: 'docs'; command: DocsCommand }
	| { name: 'registry'; command: RegistryCommand }
	| { name: 'discover'; command: DiscoverCommand }
	| { name: 'policy'; command: PolicyCommand }
	| { name: 'skill'; command: SkillCommand }
	| { name: 'telemetry'; action: TelemetryAction }
	| { name: 'tui'; command: TuiCommand }
	| { name: 'status' | 'doctor'; target: DiagnosticTarget; json?: true };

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

function parseDiagnostic(
	name: 'status' | 'doctor',
	args: string[],
): Extract<Command, { name: 'status' | 'doctor' }> {
	const values = diagnosticFlags(args);
	for (const path of [values.config, values.root, values['client-config']]) {
		if (path !== undefined && (!isAbsolute(path) || path.includes('\0'))) {
			throw new UsageError('Use absolute paths for --config, --root and --client-config.');
		}
	}
	const client = clientTarget(values);
	const resolved: DiagnosticTarget = { ...selection(name, values), ...(client && { client }) };
	return { name, target: resolved, ...(values.json && { json: true }) };
}

/** Validate the entire command before any target or client discovery. */
export function parseCommand(argv: readonly string[]): Command {
	const [name, ...args] = argv;
	if (!argv.length || (!args.length && (name === 'help' || name === '--help')))
		return { name: 'help' };
	if (argv.at(-1) === '--help') return { name: 'help', topic: helpTopic(argv.slice(0, -1)) };
	if (name === 'help') return { name: 'help', topic: helpTopic(args) };
	if (name === 'telemetry') return { name: 'telemetry', action: telemetryArguments(args) };
	if (name === 'status' || name === 'doctor') return parseDiagnostic(name, args);
	if (name === 'search' || name === 'read' || name === 'list' || name === 'adr')
		return { name: 'document', command: documentArguments(name, args) };
	if (name === 'docs') return { name: 'docs', command: docsArguments(args) };
	if (name === 'install' || name === 'restore')
		return { name: 'client', command: clientArguments(name, args) };
	if (name === 'tui') return { name: 'tui', command: tuiArguments(args) };
	if (name === 'skill') return { name: 'skill', command: skillArguments(args) };
	if (name === 'policy') return { name: 'policy', command: policyArguments(args) };
	if (name === 'completion') return { name: 'completion', command: completionArguments(args) };
	if (name === 'discover') return { name: 'discover', command: discoverArguments(args) };
	if (
		name === 'init' ||
		name === 'edit' ||
		name === 'discovery' ||
		name === 'project' ||
		name === 'link' ||
		name === 'unlink'
	) {
		return { name: 'registry', command: registryArguments(name, args) };
	}
	if (name === 'version' || name === '--version') {
		if (!args.length) return { name: 'version' };
		if (args.length === 1 && args[0] === '--json') return { name: 'version', json: true };
	}
	throw new UsageError('Unknown command or unexpected arguments.');
}
