import type {
	RegistrationEvidence,
	VSCodeEvidence,
	VSCodeTarget,
} from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import type { ProjectSelector } from '../../projects/resolveProject.ts';
import { inspectFile } from '../configuration.ts';
import { nonblank, unrecognized } from '../launch.ts';
import { hasSubstitution, inspectStdio, selectMcpServer, stdioCandidate } from '../mcpServers.ts';
import { selectRegistration } from '../selection.ts';
import { validEditorFile, validEditorLaunch } from './editor.ts';

type Format = VSCodeEvidence['format'];
const PORTABLE_FIELDS = new Set(['type', 'command', 'args', 'env', 'cwd', 'tools']);
const LOCAL_ONLY = ['command', 'args', 'env', 'envFile', 'cwd', 'sandboxEnabled', 'sandbox'];

function validPortableLaunch(server: Record<string, unknown>) {
	const { tools } = server;
	return (
		Object.keys(server).every((key) => PORTABLE_FIELDS.has(key)) &&
		(tools === undefined || (Array.isArray(tools) && tools.every(nonblank)))
	);
}

function editorEnvValue(value: unknown) {
	return value === null || Number.isFinite(value);
}

/** Called only for validated tool lists, development settings and sandbox rules. */
function referencesVariable(value: unknown): boolean {
	if (typeof value === 'string') return hasSubstitution(value);
	if (Array.isArray(value)) return value.some(referencesVariable);
	return isRecord(value) && Object.values(value).some(referencesVariable);
}

function inspect(
	server: unknown,
	format: Exclude<Format, 'unknown'>,
	binding?: ProjectSelector,
): RegistrationEvidence {
	if (!isRecord(server)) return unrecognized('invalid');
	const { type, cwd, url } = server;
	if (type !== undefined && !nonblank(type)) return unrecognized('invalid');
	if ('url' in server) {
		if (!nonblank(url) || LOCAL_ONLY.some((key) => key in server)) return unrecognized('invalid');
		if (type === 'stdio' || type === 'local') return unrecognized('invalid');
		return unrecognized('unknown');
	}
	if (type === 'http' || type === 'sse') return unrecognized('invalid');
	if (type !== undefined && type !== 'stdio' && !(format === 'portable' && type === 'local'))
		return unrecognized('unknown');
	const editor = format === 'editor-managed';
	if (cwd !== undefined && !nonblank(cwd)) return unrecognized('invalid');
	if (!(editor ? validEditorLaunch(server) : validPortableLaunch(server)))
		return unrecognized('invalid');
	const launch = inspectStdio(server, true, binding, editor ? editorEnvValue : undefined);
	if (launch.registration === 'invalid') return launch;
	if (
		server.envFile !== undefined ||
		(cwd !== undefined && hasSubstitution(cwd)) ||
		[server.tools, server.dev, server.sandbox].some(referencesVariable)
	)
		return unrecognized('unknown');
	return launch;
}

function select(
	value: unknown,
	jsonc: boolean,
	selected?: string,
	binding?: ProjectSelector,
): { format: Format; facts: RegistrationEvidence } {
	if (!isRecord(value) || ('servers' in value && 'mcpServers' in value))
		return { format: 'unknown', facts: unrecognized('invalid') };
	if ('mcpServers' in value) {
		const facts = jsonc
			? unrecognized('invalid')
			: selectMcpServer(value, selected, (server) => inspect(server, 'portable', binding));
		return { format: 'portable', facts };
	}
	if (!validEditorFile(value))
		return {
			format: 'servers' in value ? 'editor-managed' : 'unknown',
			facts: unrecognized('invalid'),
		};
	if (!('servers' in value)) return { format: 'unknown', facts: unrecognized('missing') };
	const facts = selectRegistration(value.servers, selected, stdioCandidate, (server) => {
		const launch = inspect(server, 'editor-managed', binding);
		if (launch.registration === 'configured' && referencesVariable(value.sandbox))
			return unrecognized('unknown');
		return launch;
	});
	return { format: 'editor-managed', facts };
}

/** Identify the file's schema, never the active harness, execution host or workspace. */
export function inspectVSCode(target: VSCodeTarget, binding?: ProjectSelector): VSCodeEvidence {
	const config = inspectFile(target.file, 'detect');
	const { format, facts } =
		config.state === 'found'
			? select(config.value, config.syntax === 'jsonc', target.server, binding)
			: { format: 'unknown' as const, facts: unrecognized(config.state) };
	return {
		platform: 'vscode',
		scope: 'explicit file',
		format,
		connection: 'unknown',
		registration: facts.registration,
		binding: facts.binding,
		...(facts.mode && { mode: facts.mode }),
	};
}
