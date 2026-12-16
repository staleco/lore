import type { ClientEvidence, Finding } from './types.ts';

export const CLIENT_NAMES = {
	opencode: 'OpenCode',
	codex: 'Codex',
	'claude-code': 'Claude Code',
	antigravity: 'Antigravity',
	cursor: 'Cursor',
	vscode: 'VS Code',
};

const DISABLED_ADVICE = 'Check whether this registration should remain disabled.';
const LITERAL_LAUNCH_ADVICE =
	'Check file permissions and the direct Node launch. Lore cannot verify envFile, substitutions or remote servers.';
const FILE_ADVICE = {
	missing: 'Check the inspected file and registration name. Other configuration layers may differ.',
	disabled: DISABLED_ADVICE,
	ambiguous: 'Select one file with --client-config and one registration with --server.',
	unknown:
		'Check file permissions and use a direct Node launch with literal arguments and no substitutions.',
};

const ADVICE = {
	opencode: {
		...FILE_ADVICE,
		invalid: 'Check OpenCode V2 mcp.servers, JSONC syntax and local server arguments.',
		unknown:
			'Check file permissions and use a direct Node command with this checkout’s absolute MCP entrypoint.',
	},
	codex: {
		missing: 'Check that --server matches the name in the supplied Codex registration.',
		disabled: DISABLED_ADVICE,
		ambiguous: 'Supply only one Codex registration.',
		invalid: 'Supply one complete codex mcp get NAME --json object and check its launch arguments.',
		unknown: 'Check for a direct stdio Node command with this checkout’s absolute MCP entrypoint.',
	},
	'claude-code': {
		...FILE_ADVICE,
		invalid: 'Check the standalone Claude Code mcpServers JSON file and stdio launch arguments.',
	},
	antigravity: {
		...FILE_ADVICE,
		invalid:
			'Check Antigravity mcp_config.json, the stdio launch, tool filters and timeoutSeconds.',
	},
	cursor: {
		...FILE_ADVICE,
		invalid: 'Check Cursor mcp.json for a single transport and valid stdio fields.',
		unknown: LITERAL_LAUNCH_ADVICE,
	},
	vscode: {
		...FILE_ADVICE,
		invalid:
			'Check the launch fields and use either portable mcpServers JSON or editor-managed servers JSON/JSONC.',
		unknown: LITERAL_LAUNCH_ADVICE,
	},
};

const CONNECTION_ADVICE = {
	antigravity: 'Check MCP Servers in Antigravity or /mcp in the intended CLI session.',
	codex: 'Check /mcp in the intended Codex session. A registration only describes configuration.',
	cursor: 'Check Customize > MCPs for the intended folder in Cursor.',
	vscode: 'Run MCP: List Servers in the intended VS Code session and check the execution host.',
};

function connectionCheck(client: ClientEvidence): Finding {
	if (!('snapshot' in client))
		return {
			level: 'WARN',
			label: `${CLIENT_NAMES[client.platform]} connection: unknown`,
			advice: CONNECTION_ADVICE[client.platform],
		};
	const claude = client.platform === 'claude-code';
	const source = claude ? 'Claude Code system/init' : 'Client snapshot';
	const label = `${source} (registration name only): ${client.connection}`;
	if (client.snapshot === 'invalid')
		return {
			level: 'FAIL',
			label,
			advice: claude
				? 'Supply one Claude Code system/init JSON event with mcp_servers through stdin.'
				: 'Supply a complete, bounded OpenCode GET /api/mcp JSON response through stdin.',
		};
	if (client.connection === 'connected') return { level: 'PASS', label };
	return {
		level: 'WARN',
		label,
		advice: claude
			? 'Check /mcp in the intended Claude Code session. Initialization can precede connection.'
			: client.dynamic
				? 'Check /mcps in the intended location. Use --server with the exact current name and --client-status-stdin.'
				: 'Check /mcps in the intended OpenCode location or supply a current snapshot with --client-status-stdin.',
	};
}

/** Registration, literal selectors and observed connection are independent findings. */
export function clientChecks(client: ClientEvidence): Finding[] {
	const { registration, scope, platform } = client;
	const checks: Finding[] = [];
	const label = `${CLIENT_NAMES[platform]} registration (${scope}): ${registration}`;
	if (platform === 'opencode' && client.adapter?.state === 'conflict')
		checks.push({
			level: 'FAIL',
			label: 'Adapter restoration blocked',
			advice: 'Inspect the managed plugin and receipt before making changes.',
		});
	if (platform === 'opencode' && client.dynamic)
		checks.push({ level: 'PASS', label: 'OpenCode adapter on disk' });
	else if (registration === 'configured') checks.push({ level: 'PASS', label });
	else
		checks.push({
			level: registration === 'disabled' ? 'WARN' : 'FAIL',
			label,
			advice: ADVICE[platform][registration],
		});
	if (client.binding === 'different arguments')
		checks.push({
			level: 'WARN',
			label: 'Registration and probe use different arguments',
			advice:
				'Compare the workspace or policy and root paths. The probe covers only the explicit CLI target.',
		});
	return [...checks, connectionCheck(client)];
}
