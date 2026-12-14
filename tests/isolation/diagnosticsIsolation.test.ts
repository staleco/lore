import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { localServer, syntheticClient } from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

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
