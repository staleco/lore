import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { localServer, snapshot, syntheticClient } from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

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
