import type { ConnectionState } from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';

function state(status: string): ConnectionState {
	if (status === 'connected') return 'connected';
	if (status === 'failed' || status === 'needs-auth' || status === 'disabled')
		return 'disconnected';
	return 'unknown';
}

/** One system/init observation. Neither the event's cwd nor its tool list identifies a project. */
export function connection(value: unknown, name: string | undefined): ConnectionState {
	if (
		!isRecord(value) ||
		value.type !== 'system' ||
		value.subtype !== 'init' ||
		!Array.isArray(value.mcp_servers)
	)
		throw new Error('Expected a Claude Code initialization event.');
	const names = new Set<string>();
	let result: ConnectionState = 'unknown';
	for (const entry of value.mcp_servers as unknown[]) {
		if (
			!isRecord(entry) ||
			typeof entry.name !== 'string' ||
			!entry.name.trim() ||
			entry.name.includes('\0') ||
			names.has(entry.name) ||
			typeof entry.status !== 'string' ||
			!entry.status.trim() ||
			('source' in entry && typeof entry.source !== 'string')
		)
			throw new Error('Invalid or ambiguous MCP server status.');
		names.add(entry.name);
		if (entry.name === name) result = state(entry.status);
	}
	return result;
}
