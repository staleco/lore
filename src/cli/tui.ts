import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import { discoverWorkspace } from '../projects/discoverWorkspace.ts';
import { createProjectSession } from '../projects/projectSession.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { resolveRegisteredBinding } from '../registry/bindings.ts';
import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { RUNTIME } from '../runtime.ts';
import { type Capture, record } from '../telemetry/events.ts';
import type { Output } from './output.ts';
import type { TuiBrowseCommand, TuiCommand, TuiOnboardCommand } from './tuiArguments.ts';

const TUI_RESOLVER_PATH = resolve(
	import.meta.dirname,
	'../../packages/lore-tui/src/resolveBinary.ts',
);
const INTERACTIVE_REQUIRED =
	'Interactive terminal required. Run lore tui in a TTY or use lore search, read, list, adr or project commands.';
const MISSING_BINARY =
	'Optional Lore TUI binary is not installed. Run pnpm run build:tui from the Lore checkout to build it locally.';
const BINDING_FAILED =
	'Could not bind the requested project read-only. Check lore status and verify the policy or link.';
const DISCOVERY_DISABLED =
	'Assisted discovery is disabled (discovery: explicit). Enable it with lore discovery set assisted, or run lore tui onboard without --workspace.';
const INVALID_DISCOVERY_POLICY =
	'Invalid lore.config.json in this checkout. Fix the policy file before registering.';
const LAUNCH_FAILED = 'Failed to launch the Lore TUI binary.';

export interface ResolvedTuiBinary {
	readonly path: string;
	readonly source: 'platform-package' | 'local-build';
}

export type TuiRunner = (binaryPath: string, args: readonly string[]) => number;

export interface TuiRunOptions {
	readonly capture?: Capture | undefined;
	readonly directory?: string;
	readonly interactive?: boolean;
	readonly resolveBinary?: () =>
		| ResolvedTuiBinary
		| undefined
		| Promise<ResolvedTuiBinary | undefined>;
	readonly nodeBin?: string;
	readonly serverScript?: string;
	readonly cliScript?: string;
	readonly runner?: TuiRunner;
}

/** Dynamically load the optional TUI resolver so Node-only installs work without packages/. */
export async function resolveOptionalTuiBinary(
	resolverPath: string = TUI_RESOLVER_PATH,
): Promise<ResolvedTuiBinary | undefined> {
	try {
		const loaded: unknown = await import(pathToFileURL(resolverPath).href);
		if (
			typeof loaded !== 'object' ||
			loaded === null ||
			!('resolveTuiBinary' in loaded) ||
			typeof loaded.resolveTuiBinary !== 'function'
		) {
			return undefined;
		}
		return (loaded.resolveTuiBinary as () => ResolvedTuiBinary | undefined)();
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND') {
			return undefined;
		}
		throw error;
	}
}

function bindingArgs(
	command: TuiBrowseCommand,
	directory: string,
	cliScript: string,
): readonly string[] {
	if (command.workspace !== undefined) {
		resolveProject(directory, command.workspace).bind(true);
		return ['--cli-script', cliScript, '--workspace', command.workspace];
	}
	if (command.project !== undefined) {
		const target = resolveRegisteredBinding(directory, command.project).verify();
		return [
			'--cli-script',
			cliScript,
			'--project',
			command.project,
			'--config',
			target.policyPath,
			'--root',
			target.docsRoot,
		];
	}
	createProjectSession({
		policyPath: command.config,
		...(command.root !== undefined && { docsRoot: command.root }),
		readOnly: true,
	});
	return [
		'--config',
		command.config,
		...(command.root !== undefined ? ['--root', command.root] : []),
	];
}

function spawnTui(binaryPath: string, args: readonly string[]): number {
	const result = spawnSync(binaryPath, args, { stdio: 'inherit', shell: false });
	if (result.error) return -1;
	if (result.signal) return 1;
	return result.status ?? 1;
}

type PreparedLaunch =
	| { readonly kind: 'args'; readonly args: readonly string[] }
	| { readonly kind: 'output'; readonly output: Output };

function resolveOnboardPrefill(command: TuiOnboardCommand, directory: string): PreparedLaunch {
	if (command.workspace === undefined) return { kind: 'args', args: [] };

	let result: ReturnType<typeof discoverWorkspace>;
	try {
		result = discoverWorkspace(directory, command.workspace);
	} catch (error) {
		return {
			kind: 'output',
			output: { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` },
		};
	}

	switch (result.state) {
		case 'disabled':
			return { kind: 'output', output: { code: 1, stdout: '', stderr: `${DISCOVERY_DISABLED}\n` } };
		case 'linked':
			return {
				kind: 'output',
				output: {
					code: 0,
					stdout: `Workspace already linked.\nProject: ${result.projectId}\n`,
					stderr: '',
				},
			};
		case 'invalid-policy':
			return {
				kind: 'output',
				output: { code: 1, stdout: '', stderr: `${INVALID_DISCOVERY_POLICY}\n` },
			};
		case 'registerable-policy':
			return {
				kind: 'args',
				args: [
					'--prefill-action',
					'add',
					...(result.suggestedId !== undefined ? ['--prefill-id', result.suggestedId] : []),
					'--prefill-config',
					result.policyPath,
					'--prefill-repo',
					result.checkoutRoot,
				],
			};
		case 'existing-project':
			return {
				kind: 'args',
				args: [
					'--prefill-action',
					'link',
					'--prefill-id',
					result.projectId,
					'--prefill-repo',
					result.checkoutRoot,
				],
			};
		case 'docs-only':
		case 'none':
			return {
				kind: 'args',
				args: ['--prefill-action', 'link', '--prefill-repo', result.checkoutRoot],
			};
	}
}

function prepareLaunch(
	command: TuiCommand,
	options: TuiRunOptions,
	directory: string,
): PreparedLaunch {
	const nodeBin = options.nodeBin ?? process.execPath;
	const debugFlag = command.debug ? ['--debug'] : [];
	if (command.mode === 'onboard') {
		const prefill = resolveOnboardPrefill(command, directory);
		if (prefill.kind === 'output') return prefill;
		return {
			kind: 'args',
			args: [
				'--mode',
				'onboard',
				'--node-bin',
				nodeBin,
				'--cli-script',
				options.cliScript ?? RUNTIME.cli,
				...prefill.args,
				...debugFlag,
			],
		};
	}
	try {
		const mcpBinding = bindingArgs(command, directory, options.cliScript ?? RUNTIME.cli);
		return {
			kind: 'args',
			args: [
				'--mode',
				'browse',
				'--node-bin',
				nodeBin,
				'--server-script',
				options.serverScript ?? MCP_ENTRYPOINT,
				...mcpBinding,
				...debugFlag,
			],
		};
	} catch {
		return { kind: 'output', output: { code: 1, stdout: '', stderr: `${BINDING_FAILED}\n` } };
	}
}

/** Launch the optional Charm TUI binary for read-only browsing or interactive project onboarding. */
export async function runTui(command: TuiCommand, options: TuiRunOptions = {}): Promise<Output> {
	if (RUNTIME.packaged) {
		return {
			code: 1,
			stdout: '',
			stderr:
				'The npm package omits the TUI. Use lore init, project, list, search or read instead.\n',
		};
	}
	const interactive = options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
	if (!interactive) return { code: 1, stdout: '', stderr: `${INTERACTIVE_REQUIRED}\n` };

	const directory = options.directory ?? registryDirectory();
	const prepared = prepareLaunch(command, options, directory);
	if (prepared.kind === 'output') return prepared.output;

	const binary = await (options.resolveBinary ?? resolveOptionalTuiBinary)();
	if (!binary) return { code: 1, stdout: '', stderr: `${MISSING_BINARY}\n` };

	const code = (options.runner ?? spawnTui)(binary.path, prepared.args);
	if (code < 0) return { code: 1, stdout: '', stderr: `${LAUNCH_FAILED}\n` };
	record(options.capture, { event: 'lore_tui_launched', interface: 'tui', mode: command.mode });
	const normalized: 0 | 1 | 2 = code === 0 ? 0 : code === 2 ? 2 : 1;
	return { code: normalized, stdout: '', stderr: '' };
}
