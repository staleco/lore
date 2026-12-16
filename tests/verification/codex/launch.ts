import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { resolveProject } from '../../../src/projects/resolveProject.ts';
import { validWorkspace } from '../../../src/projects/workspace.ts';
import { registryDirectory } from '../../../src/registry/location.ts';
import { storedPath } from '../../../src/registry/paths.ts';

/** Only the synthetic host can supply this baseline. A registration export cannot establish it. */
function emptyLocalSettings(request: Record<string, unknown>) {
	const { host, settings } = request;
	return (
		host === 'local' &&
		isRecord(settings) &&
		Object.getPrototypeOf(settings) === Object.prototype &&
		Reflect.ownKeys(settings).length === 0
	);
}

/** Accept exactly one fresh invocation. Never forward caller-supplied options or defaults. */
function explicitWorkspace(input: unknown) {
	if (!isRecord(input) || Object.getPrototypeOf(input) !== Object.prototype) return;
	const fields = ['host', 'settings', 'argv'];
	if (Reflect.ownKeys(input).length !== fields.length) return;
	if (!fields.every((key) => Object.hasOwn(input, key))) return;
	if (!emptyLocalSettings(input)) return;
	const { argv } = input;
	if (!Array.isArray(argv) || argv.length !== 3 || argv[0] !== 'exec' || argv[1] !== '--cd') return;
	const directory: unknown = argv[2];
	if (storedPath(directory) && validWorkspace(directory)) return directory;
}

/** Keep the proposed --config value structured and in memory. Nothing here executes a command. */
function proposal(config: string, workspace: string) {
	const server = Object.freeze({
		command: process.execPath,
		args: Object.freeze([MCP_ENTRYPOINT, '--workspace', workspace, '--read-only'] as const),
		env: Object.freeze({ XDG_CONFIG_HOME: config }),
	});
	return Object.freeze({
		outcome: 'preview',
		argv: Object.freeze(['exec', '--cd', workspace] as const),
		override: Object.freeze({ 'mcp_servers.lore': server }),
	} as const);
}

/** The fixture supplies the registry base independently of the synthetic Codex request. */
export function previewLaunch(config: string, input: unknown) {
	const workspace = explicitWorkspace(input);
	if (!workspace || !storedPath(config)) return { outcome: 'refused' } as const;
	try {
		resolveProject(registryDirectory(config), workspace).verify();
	} catch {
		// An inactive workspace must reveal neither the project nor why verification failed.
		return { outcome: 'inactive' } as const;
	}
	return proposal(config, workspace);
}
