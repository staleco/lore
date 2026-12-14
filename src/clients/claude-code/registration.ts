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
import { unrecognized } from '../launch.ts';
import { inspectStdio, selectMcpServer } from '../mcpServers.ts';
import type { Match } from '../selection.ts';
import { connection } from './connection.ts';

const STDIO_FIELDS = new Set(['type', 'command', 'args', 'env', 'timeout']);

function inspect(server: unknown, binding?: ProjectSelector): RegistrationEvidence {
	if (!isRecord(server)) return unrecognized('invalid');
	const { type = 'stdio', timeout } = server;
	if (typeof type !== 'string' || !type.trim()) return unrecognized('invalid');
	if (type !== 'stdio') return unrecognized('unknown');
	if (
		Object.keys(server).some((key) => !STDIO_FIELDS.has(key)) ||
		(timeout !== undefined &&
			(typeof timeout !== 'number' || !Number.isSafeInteger(timeout) || timeout <= 0))
	)
		return unrecognized('invalid');
	return inspectStdio(server, true, binding);
}

/** Only a standalone MCP configuration is in scope, never Claude's private settings hierarchy. */
export function registration(value: unknown, selected?: string, binding?: ProjectSelector): Match {
	return selectMcpServer(value, selected, (server) => inspect(server, binding));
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
