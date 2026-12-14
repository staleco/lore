import type {
	CursorEvidence,
	CursorTarget,
	RegistrationEvidence,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { inspectFile } from '../configuration.ts';
import { nonblank, unrecognized } from '../launch.ts';
import { inspectStdio, selectMcpServer } from '../mcpServers.ts';

const STDIO_FIELDS = new Set(['command', 'args', 'env', 'envFile']);

function inspect(server: unknown, binding?: ProjectSelector): RegistrationEvidence {
	if (!isRecord(server)) return unrecognized('invalid');
	const { type, url, envFile } = server;
	if (type !== undefined && !nonblank(type)) return unrecognized('invalid');
	if ('url' in server) {
		if (
			!nonblank(url) ||
			type === 'stdio' ||
			Object.keys(server).some((key) => STDIO_FIELDS.has(key))
		)
			return unrecognized('invalid');
		return unrecognized('unknown');
	}
	if (type === 'http' || type === 'sse') return unrecognized('invalid');
	if (type !== undefined && type !== 'stdio') return unrecognized('unknown');
	if (
		Object.keys(server).some((key) => key !== 'type' && !STDIO_FIELDS.has(key)) ||
		(envFile !== undefined && !nonblank(envFile))
	)
		return unrecognized('invalid');
	const launch = inspectStdio(server, true, binding);
	// A referenced environment is outside the one-file inspection boundary.
	if (envFile !== undefined && launch.registration !== 'invalid') return unrecognized('unknown');
	return launch;
}

/** Inspect one Cursor file without resolving variables, loading envFile or assuming enablement. */
export function inspectCursor(target: CursorTarget, binding?: ProjectSelector): CursorEvidence {
	const config = inspectFile(target.file, 'json');
	const {
		registration,
		mode,
		binding: comparison,
	} = config.state === 'found'
		? selectMcpServer(config.value, target.server, (server) => inspect(server, binding))
		: unrecognized(config.state);
	return {
		platform: 'cursor',
		scope: 'explicit file',
		connection: 'unknown',
		registration,
		binding: comparison,
		...(mode && { mode }),
	};
}
