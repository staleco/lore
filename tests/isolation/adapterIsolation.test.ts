import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openCodePlugin } from '../../src/clients/opencode/plugin.ts';
import { MCP_ENTRYPOINT } from '../../src/diagnostics/installation.ts';
import { catalog, initialize, mcpProcess, payload } from '../helpers/mcpProcess.ts';
import { openCodeContext } from '../helpers/openCodeContext.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

it('isolates simultaneous plugin locations even when the registry permits writes', async () => {
	const { home, config, nested, tree, atlas, meridian } = syntheticWorkspace();
	const plugin = openCodePlugin({ node: process.execPath, server: MCP_ENTRYPOINT, config });
	const path = 'common.md';
	const first = atlas.seed(path, 'one');
	const second = meridian.seed(path, 'two');
	async function start(directory: string) {
		const { context, servers } = openCodeContext(directory);
		await plugin.setup(context);
		const launch = servers.get('lore');
		if (!launch) throw new Error('Expected a registered location.');
		const [node, script, ...args] = launch.command;
		expect(node).toBe(process.execPath);
		expect(script).toBe(MCP_ENTRYPOINT);
		expect(launch.environment.XDG_CONFIG_HOME).toBe(config);
		const server = mcpProcess(args, script, home);
		await initialize(server);
		return server;
	}
	const [a, b] = await Promise.all([start(nested), start(tree)]);
	expect(payload(await a.call('read_doc', { path })).content).toBe('one');
	expect(payload(await b.call('read_doc', { path })).content).toBe('two');
	for (const server of [a, b]) {
		expect(await catalog(server)).toHaveLength(5);
		expect(
			(await server.call('write_doc', { path, content: 'changed', overwrite: true })).isError,
		).toBe(true);
		expect(
			(await server.call('edit_doc', { path, target: 'one', replacement: 'changed' })).isError,
		).toBe(true);
		expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	}
	expect(readFileSync(first, 'utf8')).toBe('one');
	expect(readFileSync(second, 'utf8')).toBe('two');
}, 15_000);
