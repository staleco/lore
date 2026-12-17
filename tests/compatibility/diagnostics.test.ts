import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import {
	antigravityConfig,
	claudeConfig,
	codexRegistration,
	cursorConfig,
	localServer,
	snapshot,
	stdioServer,
	syntheticClient,
	vscodeConfig,
} from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

it('keeps a successful probe visible without resolving VS Code inputs', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = vscodeConfig(base, {
		// biome-ignore lint/suspicious/noTemplateCurlyInString: synthetic VS Code input placeholder syntax
		notes: { ...stdioServer('--config', policyPath), env: { TOKEN: '${input:private-input}' } },
	});
	const result = await cliProcess(base, [
		'doctor',
		'--platform=vscode',
		'--client-config',
		file,
		'--config',
		policyPath,
	]);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('VS Code configuration format: editor-managed');
	expect(result.stdout).toContain('FAIL  VS Code registration (explicit file): unknown');
	expect(result.stdout).toContain('WARN  VS Code connection: unknown');
	expect(result.stdout).toContain('Registration vs probe: unknown');
	expect(result.stdout).toContain('MCP probe: available');
	expect(result.stderr).toContain('MCP: List Servers');
	expect(JSON.stringify(result)).not.toMatch(/private|TOKEN|Client snapshot/i);
}, 15_000);

it('keeps a successful probe visible when Cursor depends on an external environment', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = cursorConfig(base, {
		notes: { ...stdioServer('--config', policyPath), envFile: 'private-vars' },
	});
	const result = await cliProcess(base, [
		'doctor',
		'--platform=cursor',
		'--client-config',
		file,
		'--config',
		policyPath,
	]);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('FAIL  Cursor registration (explicit file): unknown');
	expect(result.stdout).toContain('WARN  Cursor connection: unknown');
	expect(result.stdout).toContain('Registration vs probe: unknown');
	expect(result.stdout).toContain('MCP probe: available');
	expect(result.stderr).toContain('envFile');
	expect(JSON.stringify(result)).not.toMatch(/private-vars|Client snapshot|Codex|Antigravity/i);
}, 15_000);

it('reports a disabled Antigravity launch without claiming a disconnected session', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = antigravityConfig(base, {
		notes: { ...stdioServer('--config', policyPath), disabled: true },
	});
	const result = await cliProcess(base, [
		'doctor',
		'--platform=antigravity',
		'--client-config',
		file,
	]);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('WARN  Antigravity registration (explicit file): disabled');
	expect(result.stdout).toContain('WARN  Antigravity connection: unknown');
	expect(result.stdout).toContain('MCP probe: untested');
	expect(result.stdout).not.toContain('Client snapshot');
});

it('keeps a Claude Code file inspection independent of client approval and connection', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = claudeConfig(base, {
		notes: { ...stdioServer('--config', policyPath), type: 'stdio' },
	});
	const result = await cliProcess(base, [
		'status',
		'--platform=claude-code',
		'--client-config',
		file,
	]);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('Configured mode (arguments): read-only');
	expect(result.stdout).toContain('Client snapshot: not supplied');
	expect(result.stdout).toContain('Client connection (system/init by name only): unknown');
	expect(result.stdout).toContain('MCP probe: untested');
	expect(result.stderr).toContain('Claude Code');
	expect(result.stderr).not.toMatch(/OpenCode|Codex/);
});

it('treats disabled Codex launch settings as evidence without selecting a project', async () => {
	const { base, policyPath } = syntheticProject();
	const value = {
		...codexRegistration('--config', policyPath),
		enabled: false,
		disabled_reason: 'private reason',
	};
	const result = await cliProcess(
		base,
		['doctor', '--platform=codex', '--client-registration-stdin'],
		JSON.stringify(value),
	);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('WARN  Codex registration (supplied JSON): disabled');
	expect(result.stdout).toContain('Project binding: unspecified');
	expect(result.stdout).toContain('MCP probe: untested');
	expect(JSON.stringify(result)).not.toMatch(/private|opencode/i);
});

it('preserves server reachability evidence when the decision preview is exhausted', async () => {
	const { base, policyPath, seed } = syntheticProject('Meridian');
	seed('records/999-final.md', 'sensitive content');
	const result = await cliProcess(base, ['doctor', '--config', policyPath]);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('PASS  MCP initialization: 2025-06-18');
	expect(result.stdout).toContain('PASS  Read-only catalog: 5 tools');
	expect(result.stdout).toContain('Probe mode: unknown');
	expect(result.stderr).toContain('ADR numbering is exhausted');
	expect(result.stderr).not.toContain('sensitive');
});

it('keeps name-based connection evidence independent of configured access and the probe', async () => {
	const { base, policyPath } = syntheticProject();
	syntheticClient(base, {
		second: { ...localServer(policyPath), disabled: true },
		first: localServer(policyPath, '--read-write'),
	});
	const args = ['status', '--platform', 'opencode', '--server', 'second'];
	const result = await cliProcess(
		base,
		[...args, '--client-status-stdin'],
		JSON.stringify(snapshot('first')),
	);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('global only): disabled');
	expect(result.stdout).toContain('Configured mode (arguments): read-only');
	expect(result.stdout).toContain('Client connection (snapshot by name only): unknown');
	expect(result.stdout).toContain('MCP probe: untested');
});
