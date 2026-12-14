import { isAbsolute } from 'node:path';
import type { Readable } from 'node:stream';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import type { ClientEvidence, ClientTarget } from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import { parseBinding } from '../../mcp/startup.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { configuration } from './configuration.ts';
import { readSnapshot } from './connection.ts';
import { SERVER_NAME } from './launch.ts';
import { adapterEvidence } from './ownership.ts';

type Match = Pick<ClientEvidence, 'registration' | 'mode' | 'binding'> & { name?: string };

function unknown(registration: Match['registration']): Match {
	return { registration, binding: 'unknown' };
}

function strings(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === 'string' && !item.includes('\0'))
	);
}

/** Compare literal launch selectors only. A configured workspace is never opened here. */
function sameArguments(a: ProjectSelector, b: ProjectSelector) {
	if ('workspace' in a) return 'workspace' in b && a.workspace === b.workspace;
	return 'policyPath' in b && a.policyPath === b.policyPath && a.docsRoot === b.docsRoot;
}

function inspect(name: string, server: unknown, binding?: ProjectSelector): Match {
	if (
		!name.trim() ||
		!isRecord(server) ||
		server.type !== 'local' ||
		!strings(server.command) ||
		('disabled' in server && typeof server.disabled !== 'boolean')
	)
		return unknown('invalid');
	const [node, entrypoint, ...args] = server.command;
	if (
		(node !== 'node' && node !== process.execPath) ||
		entrypoint !== MCP_ENTRYPOINT ||
		args.some((arg) => /\{(?:file|env):/.test(arg))
	)
		return unknown('unknown');
	try {
		const parsed = parseBinding(args);
		const same = binding && sameArguments(parsed, binding);
		return {
			name,
			registration: server.disabled ? 'disabled' : 'configured',
			mode: parsed.readOnly ? 'read-only' : 'read-write',
			binding: !binding ? 'unknown' : same ? 'same arguments' : 'different arguments',
		};
	} catch {
		return unknown('invalid');
	}
}

function candidate(server: unknown) {
	if (!isRecord(server) || !strings(server.command)) return false;
	const [first, script] = server.command;
	return (
		first === 'lore' ||
		script === MCP_ENTRYPOINT ||
		(!!script && isAbsolute(script) && script.endsWith('/src/mcp/server.ts'))
	);
}

/** Select by trusted entrypoint or explicit name. Never run commands or resolve interpolations. */
export function registration(value: unknown, selected?: string, binding?: ProjectSelector): Match {
	if (!isRecord(value)) return unknown('invalid');
	if (!('mcp' in value)) return unknown('missing');
	if (!isRecord(value.mcp)) return unknown('invalid');
	const { servers } = value.mcp;
	if (servers === undefined)
		return unknown(Object.keys(value.mcp).some((key) => key !== 'timeout') ? 'unknown' : 'missing');
	if (!isRecord(servers)) return unknown('invalid');
	if (selected) {
		if (!Object.hasOwn(servers, selected)) return unknown('missing');
		return inspect(selected, servers[selected], binding);
	}
	let match: Match | undefined;
	for (const [name, server] of Object.entries(servers)) {
		if (name !== SERVER_NAME && !candidate(server)) continue;
		if (match) return unknown('ambiguous');
		match = inspect(name, server, binding);
	}
	return match ?? unknown('missing');
}

/** Limit client diagnostics to the selected scope, retaining no client input in the report. */
export async function inspectOpenCode(
	target: ClientTarget,
	binding: ProjectSelector | undefined,
	input: Readable,
	signal: AbortSignal,
): Promise<ClientEvidence> {
	const config = configuration(target.file);
	const match =
		config.state === 'found'
			? registration(config.value, target.server, binding)
			: unknown(config.state);
	const { name, ...facts } = match;
	const adapter = target.file ? undefined : adapterEvidence();
	const dynamic =
		adapter?.state === 'installed' &&
		match.registration === 'missing' &&
		(target.server === undefined || target.server === SERVER_NAME);
	const status = target.stdin
		? await readSnapshot(input, dynamic ? SERVER_NAME : name, signal)
		: ({ connection: 'unknown', snapshot: 'not supplied' } as const);
	return {
		scope: target.file ? 'explicit file' : 'global',
		...(adapter && { adapter }),
		...(dynamic && { dynamic }),
		...(config.globalFile && { globalFile: config.globalFile }),
		...facts,
		...status,
	};
}
