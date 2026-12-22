import { isAbsolute } from 'node:path';
import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import type { RegistrationEvidence } from '../diagnostics/types.ts';
import { isRecord } from '../mcp/arguments.ts';
import { SERVER_INFO } from '../version.ts';
import { unrecognized } from './launch.ts';

/** Keep the name inside the adapter for matching a separately supplied snapshot. */
export type Match = RegistrationEvidence & { name?: string };

export function candidateLaunch(command: unknown, script: unknown) {
	return (
		command === SERVER_INFO.name ||
		command === 'lore-mcp' ||
		(typeof command === 'string' && isAbsolute(command) && command.endsWith('/lore-mcp')) ||
		script === MCP_ENTRYPOINT ||
		(typeof script === 'string' && isAbsolute(script) && /\/src\/mcp\/server\.[jt]s$/.test(script))
	);
}

/** A plausible candidate still needs full launch validation before a snapshot can match it. */
export function selectRegistration(
	servers: unknown,
	selected: string | undefined,
	candidate: (server: unknown, name: string) => boolean,
	inspect: (server: unknown) => RegistrationEvidence,
): Match {
	if (!isRecord(servers)) return unrecognized('invalid');
	let name = selected;
	if (selected === undefined) {
		for (const key of Object.keys(servers)) {
			if (key !== SERVER_INFO.name && !candidate(servers[key], key)) continue;
			if (name !== undefined) return unrecognized('ambiguous');
			name = key;
		}
	}
	if (name === undefined || !Object.hasOwn(servers, name)) return unrecognized('missing');
	if (!name.trim() || name.includes('\0')) return unrecognized('invalid');
	const facts = inspect(servers[name]);
	if (facts.registration === 'configured' || facts.registration === 'disabled')
		return { name, ...facts };
	return facts;
}
