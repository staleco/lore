import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import {
	antigravityConfig,
	claudeConfig,
	claudeInit,
	codexRegistration,
	cursorConfig,
	localServer,
	stdioServer,
	syntheticClient,
	vscodeConfig,
} from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

function markerCommand(marker: string) {
	return {
		command: process.execPath,
		args: ['-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'unexpected')`],
	};
}

const clients = {
	cursor: { name: 'Cursor', configure: cursorConfig },
	antigravity: { name: 'Antigravity', configure: antigravityConfig },
	vscode: { name: 'VS Code', configure: vscodeConfig },
};

async function checkFileIsolation(platform: keyof typeof clients) {
	const { home, nested, tree, atlas, meridian, file: registry } = syntheticWorkspace();
	const before = readFileSync(registry);
	const first = atlas.seed('common.md', 'first sentinel');
	const other = meridian.seed('common.md', 'second sentinel');
	meridian.seed('records/999-final.md', 'unused');
	const marker = join(home, 'unexpected');
	const { configure, name } = clients[platform];
	const { file, contents } = configure(tree, {
		notes: {
			...stdioServer('--workspace', tree, '--read-write'),
			...(platform !== 'antigravity' && { env: { XDG_CONFIG_HOME: tree } }),
			...(platform !== 'cursor' && { cwd: tree }),
		},
		lore: markerCommand(marker),
	});
	const args = ['status', `--platform=${platform}`, '--client-config', file];
	const [selected, denied, unsupported] = await Promise.all([
		cliProcess(home, [...args, '--server=notes', '--workspace', nested]),
		cliProcess(home, [...args, '--server=notes', '--workspace', home]),
		cliProcess(home, [...args, '--server=lore']),
	]);
	expect(selected.code).toBe(0);
	expect(selected.stdout).toContain('Project: atlas');
	expect(selected.stdout).toContain('Probe mode: read-only');
	expect(selected.stderr).toContain('different arguments');
	expect(denied.code).toBe(1);
	expect(denied.stdout).toContain('MCP probe: untested');
	expect(denied.stdout).not.toContain('Project:');
	expect(unsupported.code).toBe(1);
	expect(unsupported.stdout).toContain(`${name} registration (explicit file only): unknown`);
	expect(JSON.stringify([selected, denied, unsupported])).not.toMatch(
		/meridian|sentinel|unexpected|writeFileSync|common\.md/i,
	);
	expect(existsSync(marker)).toBe(false);
	expect(readFileSync(registry)).toEqual(before);
	expect(readFileSync(file, 'utf8')).toBe(contents);
	expect(readFileSync(first, 'utf8')).toBe('first sentinel');
	expect(readFileSync(other, 'utf8')).toBe('second sentinel');
}

it.each(['antigravity', 'cursor', 'vscode'] as const)(
	'isolates the probe from %s launch paths and never executes configured commands',
	checkFileIsolation,
	15_000,
);

it('isolates the explicit workspace from conflicting Claude Code launch and init data', async () => {
	const { home, nested, tree, atlas, meridian } = syntheticWorkspace();
	const first = atlas.seed('common.md', 'first sentinel');
	const other = meridian.seed('common.md', 'second sentinel');
	meridian.seed('records/999-final.md', 'unused');
	const marker = join(home, 'unexpected');
	const { file, contents } = claudeConfig(home, {
		notes: {
			...stdioServer('--workspace', tree, '--read-write'),
			env: { CLAUDE_PROJECT_DIR: tree, NODE_OPTIONS: '--invalid-private-option' },
		},
		lore: markerCommand(marker),
	});
	const args = [
		'status',
		'--platform=claude-code',
		'--client-config',
		file,
		'--client-status-stdin',
	];
	const event = JSON.stringify({ ...claudeInit('notes'), cwd: tree });
	const [selected, denied] = await Promise.all([
		cliProcess(home, [...args, '--server=notes', '--workspace', nested], event),
		cliProcess(
			home,
			[...args, '--server=lore', '--workspace', home],
			JSON.stringify(claudeInit('lore')),
		),
	]);
	expect(selected.code).toBe(0);
	expect(selected.stdout).toContain('Project: atlas');
	expect(selected.stdout).toContain('Probe mode: read-only');
	expect(selected.stderr).toContain('different arguments');
	expect(denied.code).toBe(1);
	expect(denied.stdout).toContain('MCP probe: untested');
	expect(denied.stdout).toContain('system/init by name only): unknown');
	expect(JSON.stringify([selected, denied])).not.toMatch(
		/meridian|sentinel|private|unexpected|writeFileSync/i,
	);
	expect(existsSync(marker)).toBe(false);
	expect(readFileSync(file, 'utf8')).toBe(contents);
	expect(readFileSync(first, 'utf8')).toBe('first sentinel');
	expect(readFileSync(other, 'utf8')).toBe('second sentinel');
}, 15_000);

it('uses only the requested workspace even when a Codex export points at a different linked tree', async () => {
	const { home, nested, tree, atlas, meridian, file } = syntheticWorkspace();
	const registry = readFileSync(file);
	const first = atlas.seed('common.md', 'first sentinel');
	const other = meridian.seed('common.md', 'second sentinel');
	meridian.seed('records/999-final.md', 'unused');
	const value = codexRegistration('--workspace', tree, '--read-write');
	value.transport.cwd = tree;
	const args = ['status', '--platform=codex', '--client-registration-stdin', '--workspace'];
	const [selected, denied] = await Promise.all([
		cliProcess(home, [...args, nested], JSON.stringify(value)),
		cliProcess(home, [...args, home], JSON.stringify(value)),
	]);
	expect(selected.code).toBe(0);
	expect(selected.stdout).toContain('Project: atlas');
	expect(selected.stdout).toContain('Probe mode: read-only');
	expect(selected.stderr).toContain('different arguments');
	expect(denied.code).toBe(1);
	expect(denied.stdout).toContain('MCP probe: untested');
	expect(denied.stdout).not.toContain('Project:');
	expect(JSON.stringify([selected, denied])).not.toMatch(/meridian|sentinel|private|common\.md/i);
	expect(readFileSync(file)).toEqual(registry);
	expect(readFileSync(first, 'utf8')).toBe('first sentinel');
	expect(readFileSync(other, 'utf8')).toBe('second sentinel');
}, 15_000);

it('never executes an arbitrary command supplied as Codex registration data', async () => {
	const { base } = syntheticProject();
	const marker = join(base, 'unexpected');
	const value = codexRegistration();
	value.transport = { ...value.transport, ...markerCommand(marker) };
	const result = await cliProcess(
		base,
		['status', '--platform=codex', '--client-registration-stdin'],
		JSON.stringify(value),
	);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('Codex registration (supplied JSON only): unknown');
	expect(JSON.stringify(result)).not.toMatch(/unexpected|writeFileSync|private/i);
	expect(existsSync(marker)).toBe(false);
});

it('checks simultaneous explicit targets without following a different registration binding', async () => {
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	const first = atlas.seed('common.md', 'first sentinel');
	const other = meridian.seed('common.md', 'second sentinel');
	meridian.seed('records/999-final.md', 'unused');
	syntheticClient(atlas.base, { notes: localServer(meridian.policyPath, '--read-write') });
	const [a, b, denied] = await Promise.all([
		cliProcess(atlas.base, ['status', '--platform', 'opencode', '--config', atlas.policyPath]),
		cliProcess(meridian.base, ['doctor', '--config', meridian.policyPath]),
		cliProcess(meridian.base, [
			'doctor',
			'--config',
			meridian.policyPath,
			'--root',
			atlas.docsRoot,
		]),
	]);
	expect(a.code).toBe(0);
	expect(a.stdout).toContain('MCP probe: available');
	expect(a.stderr).toContain('different arguments');
	expect(b.code).toBe(1);
	expect(b.stderr).toContain('ADR numbering is exhausted');
	expect(denied.code).toBe(1);
	expect(denied.stdout).toContain('MCP probe: untested');
	expect(denied.stderr).toContain('conflicting root');
	const output = JSON.stringify([a, b, denied]);
	expect(output).not.toMatch(/sentinel|Meridian|Atlas|records|common\.md/);
	expect(output).not.toContain(atlas.base);
	expect(output).not.toContain(meridian.base);
	expect(readFileSync(first, 'utf8')).toBe('first sentinel');
	expect(readFileSync(other, 'utf8')).toBe('second sentinel');
	expect(readdirSync(atlas.docsRoot)).toEqual(['common.md']);
});

it('never executes a configured command, resolves its variables or prints arbitrary client data', async () => {
	const { base } = syntheticProject();
	const marker = join(base, 'unexpected');
	const source = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'unexpected')`;
	const client = syntheticClient(base, {
		lore: {
			type: 'local',
			command: [process.execPath, '-e', source],
			environment: { KEY: '{file:private}' },
		},
	});
	const result = await cliProcess(base, ['doctor', '--platform', 'opencode']);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('global only): unknown');
	expect(result.stdout).toContain('MCP probe: untested');
	expect(JSON.stringify(result)).not.toMatch(/private|unexpected|writeFileSync/);
	expect(existsSync(marker)).toBe(false);
	expect(readFileSync(client.file, 'utf8')).toBe(client.contents);
});
