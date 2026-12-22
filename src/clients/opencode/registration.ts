import type { Readable } from 'node:stream';
import type {
	OpenCodeEvidence,
	OpenCodeTarget,
	RegistrationEvidence,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { RUNTIME } from '../../runtime.ts';
import { readSnapshot } from '../input.ts';
import { inspectLaunch, launchArguments, unrecognized } from '../launch.ts';
import { candidateLaunch, selectRegistration, type Match } from '../selection.ts';
import { configuration } from './configuration.ts';
import { connection } from './connection.ts';
import { isActivationName, reservedName, SERVER_NAME } from './launch.ts';
import { adapterEvidence } from './ownership.ts';

function inspect(server: unknown, binding?: ProjectSelector): RegistrationEvidence {
	if (
		!isRecord(server) ||
		server.type !== 'local' ||
		!launchArguments(server.command) ||
		('disabled' in server && typeof server.disabled !== 'boolean')
	)
		return unrecognized('invalid');
	const [node, ...argv] = server.command;
	if (argv.some((arg, index) => index > 0 && /\{(?:file|env):/.test(arg)))
		return unrecognized('unknown');
	return inspectLaunch(node, argv, !server.disabled, binding);
}

function candidate(server: unknown, name: string) {
	if (reservedName(name)) return true;
	if (!isRecord(server) || !launchArguments(server.command)) return false;
	return candidateLaunch(server.command[0], server.command[1]);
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
	return selectRegistration(servers, selected, candidate, (server) => inspect(server, binding));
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
	// Only the originating checkout can attest to its managed plugin and restore receipt.
	const adapter = target.file || RUNTIME.packaged ? undefined : adapterEvidence();
	const activation = target.server && isActivationName(target.server) ? target.server : undefined;
	const dynamic =
		adapter?.state === 'installed' &&
		match.registration === 'missing' &&
		(target.server === undefined || target.server === SERVER_NAME || activation !== undefined) &&
		(config.state !== 'found' || registration(config.value).registration === 'missing');
	// An on-disk loader cannot identify a live instance. Never guess from a prefix or old label.
	const status = await readSnapshot(target.stdin ? input : undefined, signal, (value) =>
		connection(value, dynamic ? activation : name),
	);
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
