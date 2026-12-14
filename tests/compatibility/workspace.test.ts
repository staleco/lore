import { expect, it } from 'vitest';
import { catalog, initialize, mcpProcess, workspaceProcess } from '../helpers/mcpProcess.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

it.each([true, false])(
	'matches explicit MCP startup and tools with readOnly=%s',
	async (readOnly) => {
		const { home, nested, atlas } = syntheticWorkspace();
		atlas.seed('decisions/0001-start.md', 'first decision');
		const flags = readOnly ? [] : ['--read-write'];
		const direct = mcpProcess(['--config', atlas.policyPath, ...flags]);
		const workspace = workspaceProcess(home, nested, ...flags);
		const [expected, actual] = await Promise.all([initialize(direct), initialize(workspace)]);
		expect(actual).toEqual(expected);
		const tools = await catalog(workspace);
		expect(tools).toHaveLength(readOnly ? 5 : 7);
		expect(tools).toEqual(await catalog(direct));
		expect(await workspace.call('describe_docs')).toEqual(await direct.call('describe_docs'));
		expect(await workspace.call('read_doc', { adrNumber: '1' })).toEqual(
			await direct.call('read_doc', { adrNumber: '1' }),
		);
		for (const server of [direct, workspace]) {
			expect(await server.finish()).toEqual({ code: 0, stderr: '' });
		}
	},
	15_000,
);
