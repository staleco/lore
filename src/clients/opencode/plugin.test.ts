import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openCodeContext } from '../../../tests/helpers/openCodeContext.ts';
import { syntheticWorkspace } from '../../../tests/helpers/syntheticWorkspace.ts';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import { linkRepository } from '../../registry/repositories.ts';
import { openCodePlugin } from './plugin.ts';

function fixture() {
	const workspace = syntheticWorkspace();
	const plugin = openCodePlugin({
		node: process.execPath,
		server: MCP_ENTRYPOINT,
		config: workspace.config,
	});
	return { ...workspace, plugin };
}

it('registers one restricted launch per local location and disposes independently', async () => {
	const { plugin, nested, tree, config } = fixture();
	const first = openCodeContext(nested);
	const second = openCodeContext(tree);
	const dispose = await plugin.setup(first.context);
	await plugin.setup(second.context);
	expect(first.servers.get('lore')).toEqual({
		type: 'local',
		command: [process.execPath, MCP_ENTRYPOINT, '--workspace', nested, '--read-only'],
		environment: { XDG_CONFIG_HOME: config },
		protocol: 'legacy',
		pool: false,
	});
	await dispose?.();
	expect(first.servers.size).toBe(0);
	expect(second.servers.get('lore')?.command).toContain(tree);
});

it('never replaces a disabled or unfamiliar server', async () => {
	const { plugin, app } = fixture();
	for (const existing of [{ disabled: true }, { type: 'remote' }, null]) {
		const { context, servers } = openCodeContext(app, existing);
		await plugin.setup(context);
		expect(servers.size).toBe(0);
	}
});

it('ignores incompatible hosts, remote locations and invalid workspace signals', async () => {
	const { plugin, app, home, tree } = fixture();
	const { context, servers } = openCodeContext(app);
	await plugin.setup({ ...context, app: { version: '1.0.0' } });
	await plugin.setup({ ...context, location: { directory: app, workspaceID: 'remote' } });
	for (const directory of ['', 'relative', home, `${tree}/../app`, join(app, 'missing')]) {
		await plugin.setup({ ...context, location: { directory } });
	}
	const substitution = join(app, '{env:OTHER}');
	mkdirSync(substitution);
	await plugin.setup({ ...context, location: { directory: substitution } });
	expect(servers.size).toBe(0);
});

it('omits the transform for ambiguous, nested or stale bindings', async () => {
	const { plugin, directory, app, nested, atlas } = fixture();
	linkRepository(directory, 'meridian', nested);
	const inner = join(app, 'unlinked');
	mkdirSync(join(inner, '.git'), { recursive: true });
	for (const location of [nested, inner, app]) {
		if (location === app) rmSync(atlas.policyPath);
		const { context, servers } = openCodeContext(location);
		expect(await plugin.setup(context)).toBeUndefined();
		expect(servers.size).toBe(0);
	}
});
