import type { Readable } from 'node:stream';
import type {
	ClaudeCodeEvidence,
	ClaudeCodeTarget,
	RegistrationEvidence,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { inspectFile } from '../configuration.ts';
import { readSnapshot } from '../input.ts';
import { inspectLaunch, launchArguments, unrecognized } from '../launch.ts';
import { candidateLaunch, selectRegistration, type Match } from '../selection.ts';
import { connection } from './connection.ts';

const STDIO_FIELDS = new Set(['type', 'command', 'args', 'env', 'timeout']);

function candidate(server: unknown) {
	if (!isRecord(server)) return false;
	return candidateLaunch(server.command, Array.isArray(server.args) ? server.args[0] : undefined);
}

function hasSubstitution(text: string) {
	return text.includes('${');
}

function inspect(server: unknown, binding?: ProjectSelector): RegistrationEvidence {
	if (!isRecord(server)) return unrecognized('invalid');
	const { type = 'stdio', command, args = [], env = {}, timeout } = server;
	if (typeof type !== 'string' || !type.trim()) return unrecognized('invalid');
	if (type !== 'stdio') return unrecognized('unknown');
	if (
		Object.keys(server).some((key) => !STDIO_FIELDS.has(key)) ||
		typeof command !== 'string' ||
		!command.trim() ||
		command.includes('\0') ||
		!launchArguments(args) ||
		!isRecord(env) ||
		(timeout !== undefined &&
			(typeof timeout !== 'number' || !Number.isSafeInteger(timeout) || timeout <= 0))
	)
		return unrecognized('invalid');
	for (const [key, value] of Object.entries(env)) {
		if (!key || key.includes('\0') || typeof value !== 'string' || value.includes('\0'))
			return unrecognized('invalid');
		if (hasSubstitution(key) || hasSubstitution(value)) return unrecognized('unknown');
	}
	if (hasSubstitution(command) || args.some(hasSubstitution)) return unrecognized('unknown');
	return inspectLaunch(command, args, true, binding);
}

/** Only a standalone MCP configuration is in scope, never Claude's private settings hierarchy. */
export function registration(value: unknown, selected?: string, binding?: ProjectSelector): Match {
	if (
		!isRecord(value) ||
		('$schema' in value && typeof value.$schema !== 'string') ||
		Object.keys(value).some((key) => key !== 'mcpServers' && key !== '$schema')
	)
		return unrecognized('invalid');
	if (!('mcpServers' in value)) return unrecognized('missing');
	return selectRegistration(value.mcpServers, selected, candidate, (server) =>
		inspect(server, binding),
	);
}

export async function inspectClaudeCode(
	target: ClaudeCodeTarget,
	binding: ProjectSelector | undefined,
	input: Readable,
	signal: AbortSignal,
): Promise<ClaudeCodeEvidence> {
	const config = inspectFile(target.file, 'json');
	const match: Match =
		config.state === 'found'
			? registration(config.value, target.server, binding)
			: unrecognized(config.state);
	const { name, ...facts } = match;
	const status = await readSnapshot(target.stdin ? input : undefined, signal, (value) =>
		connection(value, name),
	);
	return { platform: 'claude-code', scope: 'explicit file', ...facts, ...status };
}
