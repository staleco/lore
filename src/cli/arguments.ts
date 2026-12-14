import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import type { DiagnosticTarget } from '../diagnostics/types.ts';

const OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	platform: { type: 'string' },
	'client-config': { type: 'string' },
	'client-status-stdin': { type: 'boolean' },
	server: { type: 'string' },
} as const;

export type Command =
	{ name: 'version' } | { name: 'help' } | { name: 'status' | 'doctor'; target: DiagnosticTarget };

/** Only pass fixed usage errors to the terminal. Node's parse errors may quote raw input. */
export class UsageError extends Error {}

function flags(args: string[]) {
	try {
		const { values, tokens } = parseArgs({ args, options: OPTIONS, tokens: true });
		if (tokens.length !== Object.keys(values).length)
			throw new UsageError('Duplicate or unexpected option.');
		return values;
	} catch (cause) {
		if (cause instanceof UsageError) throw cause;
		throw new UsageError('Unexpected argument or missing option value.', { cause });
	}
}

function target(args: string[]): DiagnosticTarget {
	const values = flags(args);
	const { config, root, platform, server } = values;
	const file = values['client-config'];
	const stdin = values['client-status-stdin'] ?? false;
	for (const path of [config, root, file]) {
		if (path !== undefined && (!isAbsolute(path) || path.includes('\0'))) {
			throw new UsageError('Use absolute paths for --config, --root and --client-config.');
		}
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
		...(config && { binding: { policyPath: config, ...(root && { docsRoot: root }) } }),
		...(platform && {
			client: { platform, stdin, ...(file && { file }), ...(server && { server }) },
		}),
	};
}

/** Validate the entire command before any target or client discovery. */
export function parseCommand(argv: readonly string[]): Command {
	const [name, ...args] = argv;
	if (name === 'status' || name === 'doctor') return { name, target: target(args) };
	if (!args.length && (name === 'version' || name === '--version')) return { name: 'version' };
	if (!args.length && (name === 'help' || name === '--help' || !argv.length))
		return { name: 'help' };
	throw new UsageError('Expected version, status, doctor or --help.');
}
