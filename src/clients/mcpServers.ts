import type { RegistrationEvidence } from '../diagnostics/types.ts';
import { isRecord } from '../mcp/arguments.ts';
import type { ProjectSelector } from '../projects/resolveProject.ts';
import { inspectLaunch, launchArguments, nonblank, unrecognized } from './launch.ts';
import { candidateLaunch, selectRegistration, type Match } from './selection.ts';

export function stdioCandidate(server: unknown) {
	if (!isRecord(server)) return false;
	return candidateLaunch(server.command, Array.isArray(server.args) ? server.args[0] : undefined);
}

/** Select from a standalone mcpServers file. Each client validates its own entry schema. */
export function selectMcpServer(
	value: unknown,
	selected: string | undefined,
	inspect: (server: unknown) => RegistrationEvidence,
): Match {
	if (
		!isRecord(value) ||
		('$schema' in value && typeof value.$schema !== 'string') ||
		Object.keys(value).some((key) => key !== 'mcpServers' && key !== '$schema')
	)
		return unrecognized('invalid');
	if (!('mcpServers' in value)) return unrecognized('missing');
	return selectRegistration(value.mcpServers, selected, stdioCandidate, inspect);
}

export function hasSubstitution(text: string) {
	return text.includes('${');
}

/** Validate the common stdio fields without expanding or forwarding client environment values. */
export function inspectStdio(
	{ command, args = [], env = {} }: Record<string, unknown>,
	enabled: boolean,
	binding?: ProjectSelector,
	acceptNonString?: (value: unknown) => boolean,
): RegistrationEvidence {
	if (!nonblank(command) || !launchArguments(args) || !isRecord(env))
		return unrecognized('invalid');
	for (const [key, value] of Object.entries(env)) {
		if (!key || key.includes('\0')) return unrecognized('invalid');
		if (typeof value === 'string' ? value.includes('\0') : !acceptNonString?.(value))
			return unrecognized('invalid');
		if (hasSubstitution(key) || (typeof value === 'string' && hasSubstitution(value)))
			return unrecognized('unknown');
	}
	if (hasSubstitution(command) || args.some(hasSubstitution)) return unrecognized('unknown');
	return inspectLaunch(command, args, enabled, binding);
}
