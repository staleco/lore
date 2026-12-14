import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { cliProcess } from '../helpers/cliProcess.ts';
import {
	antigravityConfig,
	claudeConfig,
	claudeInit,
	codexRegistration,
	cursorConfig,
	localServer,
	snapshot,
	stdioServer,
	syntheticClient,
	vscodeConfig,
} from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

type FileClient = 'Cursor' | 'Antigravity' | 'VS Code';

function probeConfig(client: FileClient, base: string, policyPath: string) {
	const launch = {
		...stdioServer('--config', policyPath, '--read-write'),
		env: { TOKEN: 'private-value', NODE_OPTIONS: '--invalid-private-option' },
	};
	if (client === 'VS Code')
		return vscodeConfig(
			base,
			{
				'private-label': { ...launch, type: 'stdio', tools: ['private-tool'] },
				lore: { type: 'http', url: 'https://example.invalid', oauthClientId: 'private' },
			},
			'portable',
		);
	if (client === 'Cursor')
		return cursorConfig(base, {
			'private-label': { ...launch, type: 'stdio' },
			lore: { url: 'https://example.invalid', auth: { CLIENT_SECRET: 'private' } },
		});
	return antigravityConfig(base, {
		'private-label': { ...launch, enabledTools: ['private-tool'] },
		lore: { serverUrl: 'https://example.invalid', headers: { Authorization: 'private' } },
	});
}

async function checkFileProbe(client: FileClient) {
	const { base, policyPath } = syntheticProject();
	const { file, contents } = probeConfig(client, base, policyPath);
	const result = await cliProcess(base, [
		'doctor',
		`--platform=${client === 'VS Code' ? 'vscode' : client.toLowerCase()}`,
		'--client-config',
		file,
		'--server=private-label',
		'--config',
		policyPath,
	]);
	expect(result.code).toBe(0);
	if (client === 'VS Code')
		expect(result.stdout).toContain('VS Code configuration format: portable');
	expect(result.stdout).toContain(`${client} registration (explicit file only): configured`);
	expect(result.stdout).toContain('Configured mode (arguments): read-write');
	expect(result.stdout).toContain('Registration vs probe: same arguments');
	expect(result.stdout).toContain('Client workspace: unknown');
	expect(result.stdout).toContain('Client tools: unknown');
	expect(result.stdout).toContain('Client connection: unknown');
	expect(result.stdout).toContain('Probe tools: 5');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stderr).toContain(client);
	expect(JSON.stringify(result)).not.toMatch(
		/private|TOKEN|Authorization|CLIENT_SECRET|NODE_OPTIONS|example|opencode|codex|claude/i,
	);
	expect(JSON.stringify(result)).not.toContain(base);
	expect(readFileSync(file, 'utf8')).toBe(contents);
}

it.each(['Cursor', 'Antigravity', 'VS Code'] as const)(
	'keeps %s settings and configured access separate from read-only probe results',
	checkFileProbe,
	15_000,
);

it('reports a Claude Code launch, initialization event and independent probe separately', async () => {
	const { base, policyPath } = syntheticProject();
	const name = 'private-label';
	const { file, contents } = claudeConfig(base, {
		[name]: {
			...stdioServer('--config', policyPath, '--read-write'),
			env: { TOKEN: 'private-value' },
		},
		lore: stdioServer('--workspace', '/other'),
	});
	const result = await cliProcess(
		base,
		[
			'doctor',
			'--platform=claude-code',
			'--client-config',
			file,
			'--server',
			name,
			'--client-status-stdin',
			'--config',
			policyPath,
		],
		JSON.stringify(claudeInit(name)),
	);
	expect(result).toMatchObject({ code: 0, stderr: '' });
	expect(result.stdout).toContain('Claude Code registration (explicit file only): configured');
	expect(result.stdout).toContain('Configured mode (arguments): read-write');
	expect(result.stdout).toContain('Registration vs probe: same arguments');
	expect(result.stdout).toContain('Client workspace: unknown');
	expect(result.stdout).toContain('Client connection (system/init by name only): connected');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stdout).not.toMatch(/private|TOKEN|opencode|codex/i);
	expect(result.stdout).not.toContain(base);
	expect(readFileSync(file, 'utf8')).toBe(contents);
}, 15_000);

it('keeps a valid Claude Code registration visible when the event is invalid', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = claudeConfig(base, { lore: stdioServer('--config', policyPath) });
	const result = await cliProcess(
		base,
		['status', '--platform=claude-code', '--client-config', file, '--client-status-stdin'],
		JSON.stringify({ ...claudeInit('lore'), subtype: 'private' }),
	);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('explicit file only): configured');
	expect(result.stdout).toContain('Client snapshot: invalid');
	expect(result.stderr).toContain('system/init');
	expect(JSON.stringify(result)).not.toMatch(/private|opencode|codex/i);
});

it('reports supplied Codex arguments separately from the read-only probe and active session', async () => {
	const { base, policyPath } = syntheticProject();
	const value = codexRegistration('--config', policyPath, '--read-write');
	const result = await cliProcess(
		base,
		[
			'doctor',
			'--platform',
			'codex',
			'--client-registration-stdin',
			'--server',
			value.name,
			'--config',
			policyPath,
		],
		JSON.stringify(value),
	);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('Codex registration (supplied JSON only): configured');
	expect(result.stdout).toContain('Configured mode (arguments): read-write');
	expect(result.stdout).toContain('Registration vs probe: same arguments');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stdout).toContain('Client workspace: unknown');
	expect(result.stdout).toContain('Client connection: unknown');
	expect(result.stderr).toContain('Codex connection: unknown');
	expect(JSON.stringify(result)).not.toMatch(/private|opencode|snapshot|TOKEN/i);
	expect(JSON.stringify(result)).not.toContain(base);
});

it('fails an incomplete Codex export with sanitized recovery guidance', async () => {
	const { base } = syntheticProject();
	const result = await cliProcess(
		base,
		['status', '--platform=codex', '--client-registration-stdin'],
		'{"name":"private"',
	);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('Codex registration (supplied JSON only): invalid');
	expect(result.stderr).toContain('codex mcp get');
	expect(JSON.stringify(result)).not.toMatch(/private|opencode/i);
});

it('prints the manifest version and usage errors independently of broken client settings', async () => {
	const { base } = syntheticProject();
	const { file } = syntheticClient(base, {});
	writeFileSync(file, 'malformed secret');
	expect(await cliProcess(base, ['version'])).toEqual({
		code: 0,
		stdout: `lore ${manifest.version}\n`,
		stderr: '',
	});
	const usage = await cliProcess(base, ['status', '--root', base]);
	expect(usage).toMatchObject({ code: 2, stdout: '' });
	expect(usage.stderr).toContain('--config');
	expect(usage.stderr).not.toContain(base);
});

it('works without a project and explains missing registrations only when requested', async () => {
	const { base } = syntheticProject();
	const status = await cliProcess(base, ['status']);
	expect(status.code).toBe(0);
	expect(status.stdout).toContain('MCP probe: untested');
	expect(status.stderr).toContain('--config');
	const missing = await cliProcess(base, ['doctor', '--platform', 'opencode']);
	expect(missing.code).toBe(1);
	expect(missing.stderr).toContain('registration (global): missing');
	expect(missing.stderr).not.toContain(base);
});

it('checks a writable registration alongside an independent restricted probe without changing files', async () => {
	const project = syntheticProject();
	const page = project.seed('private-category/page.md', 'sensitive body');
	const { file, contents } = syntheticClient(project.base, {
		'private-label': {
			...localServer(project.policyPath, '--read-write'),
			environment: { TOKEN: 'private-token' },
		},
	});
	const result = await cliProcess(
		project.base,
		['doctor', '--platform', 'opencode', '--config', project.policyPath, '--client-status-stdin'],
		JSON.stringify(snapshot('private-label')),
	);
	expect(result.code).toBe(0);
	expect(result.stderr).toBe('');
	expect(result.stdout).toContain('Global configuration: opencode.jsonc');
	expect(result.stdout).toContain('Client snapshot: supplied');
	expect(result.stdout).toContain('Configured mode (arguments): read-write');
	expect(result.stdout).toContain('Client connection (snapshot by name only): connected');
	expect(result.stdout).toContain('MCP probe: available');
	expect(result.stdout).toContain(`Probe server: lore ${manifest.version}`);
	expect(result.stdout).toContain('Probe tools: 5');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stdout).toContain('Failures: 0');
	expect(result.stdout).not.toMatch(/private|sensitive|Atlas|synthetic|unrelated|jsonrpc/);
	expect(result.stdout).not.toContain(project.base);
	expect(readFileSync(page, 'utf8')).toBe('sensitive body');
	expect(readFileSync(file, 'utf8')).toBe(contents);
});

it('requires a file selection for competing global configs and bounds supplied evidence', async () => {
	const { base, policyPath } = syntheticProject();
	const { file } = syntheticClient(base, { notes: localServer(policyPath) });
	writeFileSync(join(base, '.config/opencode/opencode.json'), '{}');
	const args = ['status', '--platform', 'opencode'];
	const ambiguous = await cliProcess(base, args);
	expect(ambiguous.code).toBe(1);
	expect(ambiguous.stderr).toContain('--client-config');
	const invalid = await cliProcess(
		base,
		[...args, '--client-config', file, '--client-status-stdin'],
		'private malformed input',
	);
	expect(invalid.code).toBe(1);
	expect(invalid.stdout).toContain('explicit file only): configured');
	expect(invalid.stderr).not.toContain('private');
	expect(invalid.stderr).toContain('GET /api/mcp');
});
