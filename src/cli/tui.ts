import { spawnSync } from 'node:child_process';
import {
	resolveTuiBinary,
	type ResolvedTuiBinary,
} from '../../packages/lore-tui/src/resolveBinary.ts';
import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import { createProjectSession } from '../projects/projectSession.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { resolveRegisteredBinding } from '../registry/bindings.ts';
import { registryDirectory } from '../registry/location.ts';
import type { Output } from './output.ts';
import type { TuiCommand } from './tuiArguments.ts';

const INTERACTIVE_REQUIRED =
	'Interactive terminal required. Run lore tui in a TTY or use lore search, read, list or adr commands.';
const MISSING_BINARY =
	'Optional Lore TUI binary is not installed. Run pnpm run build:tui from the Lore checkout to build it locally.';
const BINDING_FAILED =
	'Could not bind the requested project read-only. Check lore status and verify the policy or link.';
const LAUNCH_FAILED = 'Failed to launch the Lore TUI binary.';

export type TuiRunner = (binaryPath: string, args: readonly string[]) => number;

export interface TuiRunOptions {
	readonly directory?: string;
	readonly interactive?: boolean;
	readonly resolveBinary?: () => ResolvedTuiBinary | undefined;
	readonly nodeBin?: string;
	readonly serverScript?: string;
	readonly runner?: TuiRunner;
}

function bindingArgs(command: TuiCommand, directory: string): readonly string[] {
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

/** Launch the optional Charm TUI binary after verifying an explicit read-only binding. */
export function runTui(command: TuiCommand, options: TuiRunOptions = {}): Output {
	const interactive = options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
	if (!interactive) return { code: 1, stdout: '', stderr: `${INTERACTIVE_REQUIRED}\n` };

	const directory = options.directory ?? registryDirectory();
	let mcpBinding: readonly string[];
	try {
		mcpBinding = bindingArgs(command, directory);
	} catch {
		return { code: 1, stdout: '', stderr: `${BINDING_FAILED}\n` };
	}

	const binary = (options.resolveBinary ?? resolveTuiBinary)();
	if (!binary) return { code: 1, stdout: '', stderr: `${MISSING_BINARY}\n` };

	const args = [
		'--node-bin',
		options.nodeBin ?? process.execPath,
		'--server-script',
		options.serverScript ?? MCP_ENTRYPOINT,
		...mcpBinding,
	];
	const code = (options.runner ?? spawnTui)(binary.path, args);
	if (code < 0) return { code: 1, stdout: '', stderr: `${LAUNCH_FAILED}\n` };
	const normalized: 0 | 1 | 2 = code === 0 ? 0 : code === 2 ? 2 : 1;
	return { code: normalized, stdout: '', stderr: '' };
}
