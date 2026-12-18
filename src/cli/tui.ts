import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import { createProjectSession } from '../projects/projectSession.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { resolveRegisteredBinding } from '../registry/bindings.ts';
import { registryDirectory } from '../registry/location.ts';
import type { Output } from './output.ts';
import type { TuiBrowseCommand, TuiCommand } from './tuiArguments.ts';

const CLI_ENTRYPOINT = resolve(import.meta.dirname, 'main.ts');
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
const LAUNCH_FAILED = 'Failed to launch the Lore TUI binary.';

export interface ResolvedTuiBinary {
	readonly path: string;
	readonly source: 'platform-package' | 'local-build';
}

export type TuiRunner = (binaryPath: string, args: readonly string[]) => number;

export interface TuiRunOptions {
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

function bindingArgs(command: TuiBrowseCommand, directory: string): readonly string[] {
	if (command.workspace !== undefined) {
		resolveProject(directory, command.workspace).bind(true);
		return ['--workspace', command.workspace];
	}
	if (command.project !== undefined) {
		const target = resolveRegisteredBinding(directory, command.project).verify();
		return ['--config', target.policyPath, '--root', target.docsRoot];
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

function buildLaunchArgs(
	command: TuiCommand,
	options: TuiRunOptions,
	directory: string,
): readonly string[] {
	const nodeBin = options.nodeBin ?? process.execPath;
	const debugFlag = command.debug ? ['--debug'] : [];
	if (command.mode === 'onboard') {
		return [
			'--mode',
			'onboard',
			'--node-bin',
			nodeBin,
			'--cli-script',
			options.cliScript ?? CLI_ENTRYPOINT,
			...debugFlag,
		];
	}
	const mcpBinding = bindingArgs(command, directory);
	return [
		'--mode',
		'browse',
		'--node-bin',
		nodeBin,
		'--server-script',
		options.serverScript ?? MCP_ENTRYPOINT,
		...mcpBinding,
		...debugFlag,
	];
}

/** Launch the optional Charm TUI binary for read-only browsing or interactive project onboarding. */
export async function runTui(command: TuiCommand, options: TuiRunOptions = {}): Promise<Output> {
	const interactive = options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
	if (!interactive) return { code: 1, stdout: '', stderr: `${INTERACTIVE_REQUIRED}\n` };

	const directory = options.directory ?? registryDirectory();
	let args: readonly string[];
	try {
		args = buildLaunchArgs(command, options, directory);
	} catch {
		return { code: 1, stdout: '', stderr: `${BINDING_FAILED}\n` };
	}

	const binary = await (options.resolveBinary ?? resolveOptionalTuiBinary)();
	if (!binary) return { code: 1, stdout: '', stderr: `${MISSING_BINARY}\n` };

	const code = (options.runner ?? spawnTui)(binary.path, args);
	if (code < 0) return { code: 1, stdout: '', stderr: `${LAUNCH_FAILED}\n` };
	const normalized: 0 | 1 | 2 = code === 0 ? 0 : code === 2 ? 2 : 1;
	return { code: normalized, stdout: '', stderr: '' };
}
