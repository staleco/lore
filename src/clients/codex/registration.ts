import type { Readable } from 'node:stream';
import type { CodexEvidence, CodexTarget, RegistrationEvidence } from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { readClientJson } from '../input.ts';
import { inspectLaunch, launchArguments, unrecognized } from '../launch.ts';

const FIELDS = new Set([
	'name',
	'enabled',
	'disabled_reason',
	'transport',
	'enabled_tools',
	'disabled_tools',
	'startup_timeout_sec',
	'tool_timeout_sec',
]);
const STDIO_FIELDS = new Set(['type', 'command', 'args', 'env', 'env_vars', 'cwd']);

function nonblank(value: unknown): value is string {
	return typeof value === 'string' && !!value.trim() && !value.includes('\0');
}

/** Inspect only the launch fields of one `codex mcp get NAME --json` export. */
export function registration(
	value: unknown,
	selected?: string,
	binding?: ProjectSelector,
): RegistrationEvidence {
	if (!isRecord(value) || Object.keys(value).some((key) => !FIELDS.has(key)))
		return unrecognized('invalid');
	const { name, enabled, disabled_reason: reason, transport } = value;
	if (
		!nonblank(name) ||
		typeof enabled !== 'boolean' ||
		(reason !== undefined && reason !== null && (enabled || typeof reason !== 'string')) ||
		!isRecord(transport) ||
		!nonblank(transport.type)
	)
		return unrecognized('invalid');
	if (selected !== undefined && selected !== name) return unrecognized('missing');
	if (transport.type !== 'stdio') return unrecognized('unknown');
	const { command, args } = transport;
	if (
		Object.keys(transport).some((key) => !STDIO_FIELDS.has(key)) ||
		!nonblank(command) ||
		!launchArguments(args)
	)
		return unrecognized('invalid');
	return inspectLaunch(command, args, enabled, binding);
}

/** Neither a configured server nor a cached tool catalog establishes a live connection. */
export async function inspectCodex(
	target: CodexTarget,
	binding: ProjectSelector | undefined,
	input: Readable,
	signal: AbortSignal,
): Promise<CodexEvidence> {
	const source = { platform: 'codex', scope: 'supplied JSON', connection: 'unknown' } as const;
	try {
		const value = await readClientJson(input, signal);
		return { ...source, ...registration(value, target.server, binding) };
	} catch {
		return { ...source, ...unrecognized('invalid') };
	}
}
