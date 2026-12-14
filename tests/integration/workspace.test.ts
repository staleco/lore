import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { snapshot, syntheticClient, workspaceServer } from '../helpers/syntheticClient.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

it('probes a nested alias read-only while inspecting an independent launch command', async () => {
	const { home, app, atlas, file } = syntheticWorkspace();
	const alias = join(home, 'alias');
	symlinkSync(app, alias);
	const workspace = join(alias, 'src', 'lib');
	const page = atlas.seed('notes/confidential.md', 'private sentinel');
	const client = syntheticClient(home, { notes: workspaceServer(workspace, '--read-write') });
	const before = readFileSync(file);
	const result = await cliProcess(
		home,
		['status', '--workspace', workspace, '--platform', 'opencode', '--client-status-stdin'],
		JSON.stringify(snapshot('notes')),
	);
	expect(result).toMatchObject({ code: 0, stderr: '' });
	expect(result.stdout).toContain('Project: atlas');
	expect(result.stdout).toContain('Registered mode: read-write');
	expect(result.stdout).toContain('Registration vs probe: same arguments');
	expect(result.stdout).toContain('Probe tools: 5');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stdout).not.toMatch(/lore-home-|lore-project-|confidential|sentinel|meridian/);
	expect(readFileSync(file)).toEqual(before);
	expect(readFileSync(client.file, 'utf8')).toBe(client.contents);
	expect(readFileSync(page, 'utf8')).toBe('private sentinel');
}, 15_000);

it('never substitutes a configured workspace for a missing or unlinked selector', async () => {
	const { home, nested, tree } = syntheticWorkspace();
	mkdirSync(join(nested, '.git'));
	syntheticClient(home, { notes: workspaceServer(tree) });
	const args = ['status', '--platform', 'opencode'];
	const absent = await cliProcess(home, args);
	expect(absent.code).toBe(0);
	expect(absent.stdout).toContain('MCP probe: untested');
	const denied = await cliProcess(home, [...args, '--workspace', nested]);
	expect(denied.code).toBe(1);
	expect(denied.stderr).toContain('lore project list');
	expect(denied.stderr).toContain('lore link ID --repo "$PWD"');
	expect(denied.stdout).toContain('MCP probe: untested');
	expect(JSON.stringify(denied)).not.toMatch(/atlas|meridian|lore-home-|lore-project-/i);
	const conflict = await cliProcess(home, ['status', '--workspace', tree, '--project', 'atlas']);
	expect(conflict).toMatchObject({ code: 2, stdout: '' });
	expect(conflict.stderr).not.toContain(home);
}, 15_000);
