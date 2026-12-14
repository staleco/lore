import type {
	AntigravityEvidence,
	AntigravityTarget,
	RegistrationEvidence,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { inspectFile } from '../configuration.ts';
import { nonblank, unrecognized } from '../launch.ts';
import { hasSubstitution, inspectStdio, selectMcpServer } from '../mcpServers.ts';

const STDIO_FIELDS = new Set([
	'command',
	'args',
	'env',
	'cwd',
	'disabled',
	'timeoutSeconds',
	'enabledTools',
	'disabledTools',
	'tools',
]);

function validFilters(value: unknown) {
	return value === undefined || (Array.isArray(value) && value.every(nonblank));
}

function validTools(value: unknown) {
	if (!isRecord(value)) return false;
	for (const [name, settings] of Object.entries(value)) {
		if (!nonblank(name) || !isRecord(settings)) return false;
		if (Object.keys(settings).some((key) => key !== 'eager' && key !== 'background')) return false;
		const { eager, background } = settings;
		if (eager !== undefined && typeof eager !== 'boolean') return false;
		if (background !== undefined && background !== 'off' && background !== 'always') return false;
	}
	return true;
}

function inspect(server: unknown, binding?: ProjectSelector): RegistrationEvidence {
	if (!isRecord(server)) return unrecognized('invalid');
	if ('serverUrl' in server || 'url' in server) {
		if ('command' in server || ('serverUrl' in server && 'url' in server))
			return unrecognized('invalid');
		return unrecognized(nonblank(server.serverUrl ?? server.url) ? 'unknown' : 'invalid');
	}
	if ('variables' in server) return unrecognized('unknown');
	const { cwd, disabled = false, timeoutSeconds, enabledTools, disabledTools, tools } = server;
	if (
		Object.keys(server).some((key) => !STDIO_FIELDS.has(key)) ||
		typeof disabled !== 'boolean' ||
		(timeoutSeconds !== undefined && !Number.isSafeInteger(timeoutSeconds)) ||
		!validFilters(enabledTools) ||
		!validFilters(disabledTools) ||
		(tools !== undefined && !validTools(tools))
	)
		return unrecognized('invalid');
	if (cwd !== undefined) {
		if (!nonblank(cwd)) return unrecognized('invalid');
		if (hasSubstitution(cwd)) return unrecognized('unknown');
	}
	return inspectStdio(server, !disabled, binding);
}

/** Only literal launch facts leave the adapter. A server name cannot identify a live session. */
export function registration(
	value: unknown,
	selected?: string,
	binding?: ProjectSelector,
): RegistrationEvidence {
	const match = selectMcpServer(value, selected, (server) => inspect(server, binding));
	const { mode } = match;
	return { registration: match.registration, binding: match.binding, ...(mode && { mode }) };
}

export function inspectAntigravity(
	target: AntigravityTarget,
	binding?: ProjectSelector,
): AntigravityEvidence {
	const config = inspectFile(target.file, 'json');
	const facts =
		config.state === 'found'
			? registration(config.value, target.server, binding)
			: unrecognized(config.state);
	return { platform: 'antigravity', scope: 'explicit file', connection: 'unknown', ...facts };
}
