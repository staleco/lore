import { createInterface } from 'node:readline/promises';
import type { Readable } from 'node:stream';
import { discoverWorkspace, type DiscoveryResult } from '../projects/discoverWorkspace.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { registerProject } from '../registry/projects.ts';
import { linkRepository } from '../registry/repositories.ts';
import { type Capture, record, recordRegistration } from '../telemetry/events.ts';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import type { Output } from './output.ts';
import { projectId } from './registryArguments.ts';

const DISCOVER_OPTIONS = {
	workspace: { type: 'string' },
	prompt: { type: 'boolean' },
	id: { type: 'string' },
} as const;

const INTERACTIVE_REQUIRED =
	'Interactive terminal required for --prompt. Run lore discover without --prompt for a read-only preview.';
const DISABLED_MESSAGE =
	'Assisted discovery is disabled (discovery: explicit). Enable it with lore discovery set assisted, or register explicitly with lore project add or lore link.';

export interface DiscoverCommand {
	readonly workspace: string;
	readonly prompt: boolean;
	readonly id?: string;
}

export type ConfirmPrompt = (question: string, signal: AbortSignal) => Promise<boolean>;

export interface DiscoverRunOptions {
	readonly capture?: Capture | undefined;
	readonly directory?: string;
	readonly interactive?: boolean;
	readonly confirm?: ConfirmPrompt;
	readonly stdin?: Readable;
	readonly signal?: AbortSignal;
}

function shellArg(value: string): string {
	if (/^[a-zA-Z0-9._/@:=-]+$/.test(value)) return value;
	return `'${value.replaceAll("'", "'\\''")}'`;
}

/** Validate `lore discover` flags before reading the registry or inspecting any workspace. */
export function discoverArguments(args: string[]): DiscoverCommand {
	const values = flags(args, DISCOVER_OPTIONS);
	if (values.workspace === undefined) {
		throw new UsageError('Supply --workspace with an absolute checkout path.');
	}
	const workspace = workspacePath(values.workspace);
	const id = values.id !== undefined ? projectId(values.id) : undefined;
	return {
		workspace,
		prompt: Boolean(values.prompt),
		...(id !== undefined && { id }),
	};
}

function previewLines(result: DiscoveryResult, requestedId?: string): Output {
	switch (result.state) {
		case 'disabled':
			return { code: 1, stdout: '', stderr: `${DISABLED_MESSAGE}\n` };
		case 'linked':
			return {
				code: 0,
				stdout: `Workspace already linked.\nProject: ${result.projectId}\n`,
				stderr: '',
			};
		case 'existing-project':
			return {
				code: 0,
				stdout: [
					'Discovery: existing project',
					`Project: ${result.projectId}`,
					`Checkout: ${result.checkoutRoot}`,
					`Next: lore link ${result.projectId} --repo ${shellArg(result.checkoutRoot)}`,
				]
					.join('\n')
					.concat('\n'),
				stderr: '',
			};
		case 'registerable-policy': {
			const id = requestedId ?? result.suggestedId;
			const nextId = id ?? 'ID';
			return {
				code: 0,
				stdout: [
					'Discovery: project policy found',
					`Suggested ID: ${id ?? 'none (pass --id ID)'}`,
					`Policy: ${result.policyPath}`,
					`Docs root: ${result.docsRoot}`,
					`Checkout: ${result.checkoutRoot}`,
					'Mode: read-only',
					`Next: lore project add ${nextId} --config ${shellArg(result.policyPath)} --repo ${shellArg(result.checkoutRoot)}`,
				]
					.join('\n')
					.concat('\n'),
				stderr: '',
			};
		}
		case 'invalid-policy':
			return {
				code: 1,
				stdout: '',
				stderr:
					'Invalid lore.config.json in this checkout. Fix the policy file before registering.\n',
			};
		case 'docs-only':
			return {
				code: 0,
				stdout: [
					'Discovery: docs directory found without lore.config.json',
					`Checkout: ${result.checkoutRoot}`,
					`Docs: ${result.docsDir}`,
					`Next: run lore init in the checkout and then lore project add, or link to an existing project with lore link ID --repo ${shellArg(result.checkoutRoot)}`,
				]
					.join('\n')
					.concat('\n'),
				stderr: '',
			};
		case 'none':
			return {
				code: 0,
				stdout: [
					'Discovery: no lore.config.json or docs directory found',
					`Checkout: ${result.checkoutRoot}`,
					'Checkout remains unlinked.',
					'Next: run lore init in the checkout to create lore.config.json and docs/.',
				]
					.join('\n')
					.concat('\n'),
				stderr: '',
			};
	}
}

async function promptTerminal(
	question: string,
	stdin: Readable,
	signal: AbortSignal,
): Promise<boolean> {
	const rl = createInterface({ input: stdin, output: process.stderr });
	try {
		const answer = await rl.question(`${question} `, { signal });
		const normalized = answer.trim().toLowerCase();
		return normalized === 'y' || normalized === 'yes';
	} finally {
		rl.close();
	}
}

async function applyPromptedAction(
	directory: string,
	result: Extract<DiscoveryResult, { state: 'existing-project' | 'registerable-policy' }>,
	options: {
		requestedId: string | undefined;
		confirm: ConfirmPrompt;
		signal: AbortSignal;
		capture: Capture | undefined;
	},
): Promise<Output> {
	const { requestedId, confirm, signal, capture } = options;
	if (result.state === 'existing-project') {
		const accepted = await confirm(
			`Link ${result.checkoutRoot} to existing project ${result.projectId}? [y/N]`,
			signal,
		);
		if (!accepted) return { code: 0, stdout: 'Declined. Checkout remains unlinked.\n', stderr: '' };
		const linked = linkRepository(directory, result.projectId, [result.checkoutRoot]);
		resolveProject(directory, result.checkoutRoot).bind(true);
		if (linked) record(capture, { event: 'lore_repository_linked', interface: 'cli' });
		return {
			code: 0,
			stdout: `Linked repository to ${result.projectId} and verified read-only binding.\n`,
			stderr: '',
		};
	}

	const id = requestedId ?? result.suggestedId;
	if (!id) {
		return {
			code: 1,
			stdout: '',
			stderr: 'Could not derive a free project ID. Rerun with --id ID.\n',
		};
	}
	const accepted = await confirm(
		`Register ${id} (read-only) and link ${result.checkoutRoot}? [y/N]`,
		signal,
	);
	if (!accepted) return { code: 0, stdout: 'Declined. Checkout remains unlinked.\n', stderr: '' };
	const changes = registerProject(directory, {
		id,
		policyPath: result.policyPath,
		docsRoot: result.docsRoot,
		readOnly: true,
		repositories: [result.checkoutRoot],
	});
	resolveProject(directory, result.checkoutRoot).bind(true);
	recordRegistration(capture, changes);
	return {
		code: 0,
		stdout: `Registered project ${id} (read-only), linked checkout and verified binding.\n`,
		stderr: '',
	};
}

/** Run opt-in assisted discovery read-only by default, or prompt in a TTY before writing. */
export async function runDiscover(
	command: DiscoverCommand,
	options: DiscoverRunOptions = {},
): Promise<Output> {
	const interactive = options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
	if (command.prompt && !interactive) {
		return { code: 1, stdout: '', stderr: `${INTERACTIVE_REQUIRED}\n` };
	}

	const signal = options.signal ?? new AbortController().signal;
	const directory = options.directory ?? registryDirectory();
	try {
		const result = discoverWorkspace(directory, command.workspace);
		if (
			!command.prompt ||
			(result.state !== 'existing-project' && result.state !== 'registerable-policy')
		) {
			return previewLines(result, command.id);
		}
		const confirm =
			options.confirm ??
			((question, abortSignal) =>
				promptTerminal(question, options.stdin ?? process.stdin, abortSignal));
		return await applyPromptedAction(directory, result, {
			requestedId: command.id,
			confirm,
			signal,
			capture: options.capture,
		});
	} catch (error) {
		if (signal.aborted) return { code: 1, stdout: '', stderr: 'Discovery interrupted.\n' };
		return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
	}
}
