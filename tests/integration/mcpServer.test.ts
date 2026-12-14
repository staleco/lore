import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { catalog, initialize, mcpProcess, payload } from '../helpers/mcpProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

it('launches native TypeScript from another directory and reports consistent identity and mode', async () => {
	const project = syntheticProject();
	project.seed('guides/start.md', 'not a startup banner');
	const server = mcpProcess(['--config', project.policyPath, '--root', project.docsRoot]);
	const init = await initialize(server);
	expect(init.serverInfo).toEqual({ name: 'lore', version: manifest.version });
	expect(init.instructions).toContain('guides (1)');
	expect(init.instructions).toContain('read-only');
	expect(JSON.stringify(init)).not.toMatch(/not a startup banner|stalehub/i);
	const description = payload(await server.call('describe_docs'));
	expect(description).toMatchObject({
		serverName: 'lore',
		serverVersion: manifest.version,
		readOnly: true,
		totalDocs: 1,
	});
	expect(JSON.stringify(description)).not.toContain(project.base);
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
});

it('recovers from malformed input with no responses for notifications or non-protocol stdout', async () => {
	const project = syntheticProject();
	const server = mcpProcess(['--config', project.policyPath]);
	await initialize(server);
	server.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 8 } });
	server.raw('{invalid');
	expect(await server.receive()).toMatchObject({ id: null, error: { code: -32700 } });
	server.send({ jsonrpc: '2.0', id: 'abc', method: 'tools/call', params: [] });
	expect(await server.receive()).toMatchObject({ id: 'abc', error: { code: -32602 } });
	expect(await server.request('ping')).toEqual({});
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
});

it('refreshes advertised categories after an authorized write', async () => {
	const project = syntheticProject();
	const server = mcpProcess(['--config', project.policyPath, '--read-write']);
	const init = await initialize(server);
	expect(init.instructions).toContain('read-write');
	expect(payload(await server.call('describe_docs')).readOnly).toBe(false);
	const result = await server.call('write_doc', { path: 'new/page.md', content: 'π'.repeat(500) });
	expect(payload(result).bytesWritten).toBe(1000);
	const tools = await catalog(server);
	expect(tools.find(({ name }) => name === 'list_docs')).toMatchObject({
		inputSchema: { properties: { category: { enum: ['new'] } } },
	});
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
});

it('keeps discovery and reads available when the last decision number is taken', async () => {
	const project = syntheticProject('Meridian');
	project.seed('records/999-final.md', 'Final decision');
	const server = mcpProcess(['--config', project.policyPath]);
	expect((await initialize(server)).instructions).toContain('records (1)');
	expect(await catalog(server)).toHaveLength(5);
	expect((await server.call('next_adr_number')).isError).toBe(true);
	expect((await server.call('describe_docs')).isError).toBe(true);
	expect(payload(await server.call('read_doc', { adrNumber: '999' })).content).toBe(
		'Final decision',
	);
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
});

it('fails before advertising metadata when the policy is invalid', async () => {
	const project = syntheticProject();
	writeFileSync(project.policyPath, 'private malformed policy');
	const server = mcpProcess(['--config', project.policyPath]);
	const { code, stderr } = await server.finish();
	expect(code).toBe(1);
	expect(stderr).toContain('Cannot bind project');
	expect(stderr).not.toContain(project.base);
	expect(stderr).not.toContain('private malformed policy');
});
