import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import { localServer, syntheticClient } from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

it('resolves the same project ID independently in concurrent developer homes', async () => {
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	const one = syntheticRegistry();
	const two = syntheticRegistry();
	const first = atlas.seed('common.md', 'first sentinel');
	const second = other.seed('common.md', 'second sentinel');
	other.seed('records/999-final.md', 'exhausted');
	initializeRegistry(one.directory);
	initializeRegistry(two.directory);
	addProject(one.directory, { id: 'shared', policyPath: atlas.policyPath });
	addProject(two.directory, { id: 'shared', policyPath: other.policyPath });
	const args = ['status', '--project', 'shared'];
	const [a, b] = await Promise.all([cliProcess(one.home, args), cliProcess(two.home, args)]);
	expect(a.code).toBe(0);
	expect(a.stdout).toContain('MCP probe: available');
	expect(b.code).toBe(1);
	expect(b.stderr).toContain('ADR numbering is exhausted');
	expect(JSON.stringify([a, b])).not.toMatch(
		/sentinel|Meridian|Atlas|common\.md|records|lore-project-/,
	);
	expect(readFileSync(first, 'utf8')).toBe('first sentinel');
	expect(readFileSync(second, 'utf8')).toBe('second sentinel');
}, 15_000);

it('blocks a redirected root even when a client supplies a usable alternative', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const before = readFileSync(file);
	syntheticClient(home, { notes: localServer(other.policyPath) });
	writeFileSync(atlas.policyPath, JSON.stringify({ ...atlas.policy, docsRoot: other.docsRoot }));
	const result = await cliProcess(home, ['status', '--project', 'atlas', '--platform', 'opencode']);
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('MCP probe: untested');
	expect(result.stderr).toContain('conflicting root');
	expect(JSON.stringify(result)).not.toContain(other.base);
	expect(readFileSync(file)).toEqual(before);
}, 15_000);
