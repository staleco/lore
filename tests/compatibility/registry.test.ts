import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import { mcpProcess } from '../helpers/mcpProcess.ts';
import { localServer, syntheticClient } from '../helpers/syntheticClient.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

it('reports the stored grant separately from inspection and actual probe access', async () => {
	const { home, directory, file } = syntheticRegistry();
	const { policyPath, docsRoot } = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath, readOnly: false });
	const before = readFileSync(file);
	const client = syntheticClient(home, { notes: localServer(policyPath, '--root', docsRoot) });
	const result = await cliProcess(home, ['status', '--project', 'atlas', '--platform', 'opencode']);
	expect(result.code).toBe(0);
	expect(result.stdout).toContain('Registered mode: read-write');
	expect(result.stdout).toContain('Configured mode (arguments): read-only');
	expect(result.stdout).toContain('Probe mode: read-only');
	expect(result.stdout).toContain('Probe tools: 5');
	expect(result.stdout).toContain('Client connection (snapshot by name only): unknown');
	expect(JSON.stringify(result)).not.toContain(policyPath);
	expect(readFileSync(file)).toEqual(before);
	expect(readFileSync(client.file, 'utf8')).toBe(client.contents);
}, 15_000);

it('keeps explicit CLI probes independent of a corrupt registry and rejects MCP project selection', async () => {
	const { home, directory, file } = syntheticRegistry();
	const { policyPath } = syntheticProject();
	initializeRegistry(directory);
	writeFileSync(file, 'private corrupt registry');
	const named = await cliProcess(home, ['status', '--project', 'atlas']);
	expect(named.code).toBe(1);
	expect(named.stdout).toContain('MCP probe: untested');
	expect(named.stderr).not.toContain('private');
	const direct = await cliProcess(home, ['status', '--config', policyPath]);
	expect(direct.code).toBe(0);
	expect(direct.stdout).toContain('MCP probe: available');
	expect((await mcpProcess(['--project', 'atlas']).finish()).code).toBe(1);
	expect(readFileSync(file, 'utf8')).toBe('private corrupt registry');
}, 15_000);
