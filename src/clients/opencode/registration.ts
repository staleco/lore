import { isAbsolute } from 'node:path';
import type { Readable } from 'node:stream';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import type {
	OpenCodeEvidence,
	OpenCodeTarget,
	RegistrationEvidence,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { inspectLaunch, launchArguments, unrecognized } from '../launch.ts';
import { configuration } from './configuration.ts';
import { readSnapshot } from './connection.ts';
import { SERVER_NAME } from './launch.ts';
import { adapterEvidence } from './ownership.ts';

type Match = RegistrationEvidence & { name?: string };

function inspect(name: string, server: unknown, binding?: ProjectSelector): Match {
	if (
		!name.trim() ||
		!isRecord(server) ||
		server.type !== 'local' ||
		!launchArguments(server.command) ||
		('disabled' in server && typeof server.disabled !== 'boolean')
	)
		return unrecognized('invalid');
	const [node, ...argv] = server.command;
	if (argv.some((arg, index) => index > 0 && /\{(?:file|env):/.test(arg)))
		return unrecognized('unknown');
	const facts = inspectLaunch(node, argv, !server.disabled, binding);
	return facts.mode ? { name, ...facts } : facts;
}

function candidate(server: unknown) {
	if (!isRecord(server) || !launchArguments(server.command)) return false;
	const [first, script] = server.command;
	return (
		first === 'lore' ||
		script === MCP_ENTRYPOINT ||
		(!!script && isAbsolute(script) && script.endsWith('/src/mcp/server.ts'))
	);
}

/** Select by trusted entrypoint or explicit name. Never run commands or resolve interpolations. */
export function registration(value: unknown, selected?: string, binding?: ProjectSelector): Match {
	if (!isRecord(value)) return unrecognized('invalid');
	if (!('mcp' in value)) return unrecognized('missing');
	if (!isRecord(value.mcp)) return unrecognized('invalid');
	const { servers } = value.mcp;
	if (servers === undefined)
		return unrecognized(
			Object.keys(value.mcp).some((key) => key !== 'timeout') ? 'unknown' : 'missing',
		);
	if (!isRecord(servers)) return unrecognized('invalid');
	if (selected) {
		if (!Object.hasOwn(servers, selected)) return unrecognized('missing');
		return inspect(selected, servers[selected], binding);
	}
	let match: Match | undefined;
	for (const [name, server] of Object.entries(servers)) {
		if (name !== SERVER_NAME && !candidate(server)) continue;
		if (match) return unrecognized('ambiguous');
		match = inspect(name, server, binding);
	}
	return match ?? unrecognized('missing');
}

/** Limit client diagnostics to the selected scope, retaining no client input in the report. */
export async function inspectOpenCode(
	target: OpenCodeTarget,
	binding: ProjectSelector | undefined,
	input: Readable,
	signal: AbortSignal,
): Promise<OpenCodeEvidence> {
	const config = configuration(target.file);
	const match: Match =
		config.state === 'found'
			? registration(config.value, target.server, binding)
			: unrecognized(config.state);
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
		platform: 'opencode',
		scope: target.file ? 'explicit file' : 'global',
		...(adapter && { adapter }),
		...(dynamic && { dynamic }),
		...(config.globalFile && { globalFile: config.globalFile }),
		...facts,
		...status,
	};
}
