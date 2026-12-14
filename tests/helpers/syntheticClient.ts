import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { syntheticWorkspace } from './syntheticWorkspace.ts';

const ENTRYPOINT = resolve(import.meta.dirname, '../../src/mcp/server.ts');

export function stdioServer(...args: string[]) {
	return { command: 'node', args: [ENTRYPOINT, ...args] };
}

/** A standalone JSON file in the caller's disposable tree, without client discovery. */
function mcpConfig(file: string, mcpServers: Record<string, unknown>) {
	const contents = JSON.stringify({ mcpServers });
	writeFileSync(file, contents, { flag: 'wx' });
	return { file, contents };
}

export function cursorConfig(base: string, servers: Record<string, unknown>) {
	const directory = join(base, '.cursor');
	mkdirSync(directory, { recursive: true });
	return mcpConfig(join(directory, 'mcp.json'), servers);
}

export function vscodeConfig(
	base: string,
	servers: Record<string, unknown>,
	format: 'portable' | 'editor-managed' = 'editor-managed',
) {
	if (format === 'portable') return mcpConfig(join(base, '.mcp.json'), servers);
	const file = join(base, '.vscode', 'mcp.json');
	mkdirSync(dirname(file), { recursive: true });
	const contents = `{
		// Editor-managed configuration
		"inputs": [{"id":"private-input","type":"promptString","description":"private","password":true}],
		"servers": ${JSON.stringify(servers)},
	}`;
	writeFileSync(file, contents, { flag: 'wx' });
	return { file, contents };
}

export function antigravityConfig(base: string, servers: Record<string, unknown>) {
	return mcpConfig(join(base, 'mcp_config.json'), servers);
}

export function claudeConfig(base: string, servers: Record<string, unknown>) {
	return mcpConfig(join(base, '.mcp.json'), servers);
}

export function claudeInit(name: string, status = 'connected') {
	return {
		type: 'system',
		subtype: 'init',
		session_id: 'private-session',
		cwd: '/private-directory',
		mcp_servers: [{ name, status, source: 'project' }],
	};
}

/** One fictional `codex mcp get` export, including fields that must stay out of reports. */
export function codexRegistration(...args: string[]) {
	return {
		name: 'private-label',
		enabled: true,
		disabled_reason: null,
		transport: {
			type: 'stdio',
			command: 'node',
			args: [ENTRYPOINT, ...args],
			env: { TOKEN: 'private-value' },
			env_vars: ['PRIVATE_KEY'],
			cwd: '/private-launch-directory',
		},
		enabled_tools: null,
		disabled_tools: [],
		startup_timeout_sec: 10,
		tool_timeout_sec: null,
	};
}

/** Build a fictional V2 local registration named independently of its server. */
export function localServer(policyPath: string, ...args: string[]) {
	return { type: 'local', command: ['node', ENTRYPOINT, '--config', policyPath, ...args] };
}

export function workspaceServer(workspace: string, ...args: string[]) {
	return { type: 'local', command: ['node', ENTRYPOINT, '--workspace', workspace, ...args] };
}

/** Keep client settings entirely inside the caller's disposable fixture. */
export function syntheticClient(base: string, servers: Record<string, unknown>) {
	const file = join(base, '.config', 'opencode', 'opencode.jsonc');
	mkdirSync(dirname(file), { recursive: true });
	const contents = `{
		// Synthetic settings
		"$schema": "https://opencode.ai/config.json",
		"mcp": { "servers": ${JSON.stringify(servers)}, },
		"unrelated": "private setting",
	}`;
	writeFileSync(file, contents);
	return { file, contents };
}

/** Synthetic GET /api/mcp response, without workstation data. */
export function snapshot(name: string, status: object = { status: 'connected' }) {
	return { location: { directory: '/synthetic/location' }, data: [{ name, status }] };
}

/** A disposable client and registry. No adapter test needs the developer's configuration. */
export function syntheticAdapter() {
	const workspace = syntheticWorkspace();
	const settings = syntheticClient(workspace.home, {
		other: { type: 'remote', url: 'https://example.invalid' },
	});
	const client = dirname(settings.file);
	const plugins = join(client, 'plugins');
	return {
		...workspace,
		settings,
		client,
		plugins,
		plugin: join(plugins, 'lore.ts'),
		receipt: join(workspace.directory, 'opencode-plugin.json'),
	};
}
