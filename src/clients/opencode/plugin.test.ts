import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { onlyServer, openCodeContext } from '../../../tests/helpers/openCodeContext.ts';
import { syntheticWorkspace } from '../../../tests/helpers/syntheticWorkspace.ts';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import { linkRepository, unlinkRepository } from '../../registry/repositories.ts';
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
	const { name, launch } = onlyServer(first.servers);
	expect(name).toMatch(/^lore_[0-9a-f]{32}$/);
	expect(onlyServer(second.servers).name).not.toBe(name);
	expect(launch).toEqual({
		type: 'local',
		command: [
			process.execPath,
			MCP_ENTRYPOINT,
			'--workspace',
			nested,
			'--read-only',
			'--expect-binding',
			expect.stringMatching(/^v1\.[a-f0-9]{32}\.[a-f0-9]{64}$/),
		],
		environment: { XDG_CONFIG_HOME: config },
		protocol: 'legacy',
		pool: false,
		codemode: false,
	});
	await dispose?.();
	expect(first.servers.size).toBe(0);
	expect(onlyServer(second.servers).launch.command).toContain(tree);
});

it('replays the original assertion after relinking and generates a new one on fresh setup', async () => {
	const { plugin, app, directory } = fixture();
	const { context, servers } = openCodeContext(app);
	const transform = context.mcp.transform.bind(context.mcp);
	let replay: Parameters<typeof transform>[0] | undefined;
	context.mcp.transform = (edit) => {
		replay = edit;
		return transform(edit);
	};
	await plugin.setup(context);
	const original = onlyServer(servers);
	if (!replay) throw new Error('Missing registration.');
	unlinkRepository(directory, app);
	linkRepository(directory, 'meridian', app);
	servers.clear();
	await transform(replay);
	expect(onlyServer(servers)).toEqual(original);
	const fresh = openCodeContext(app);
	await plugin.setup(fresh.context);
	const next = onlyServer(fresh.servers);
	expect(next.name).not.toBe(original.name);
	expect(next.launch.command).not.toEqual(original.launch.command);
});

it('never reuses a retired name or restores a disposed transform on replay', async () => {
	const { plugin, app } = fixture();
	const { context, servers } = openCodeContext(app);
	const transform = context.mcp.transform.bind(context.mcp);
	let replay: Parameters<typeof transform>[0] | undefined;
	context.mcp.transform = (edit) => {
		replay = edit;
		return transform(edit);
	};
	const dispose = await plugin.setup(context);
	const { name } = onlyServer(servers);
	if (!dispose || !replay) throw new Error('Missing registration.');
	const retired = replay;
	await dispose();
	await transform(retired);
	expect(servers.size).toBe(0);
	await plugin.setup(context);
	expect(onlyServer(servers).name).not.toBe(name);
});

it('preserves another activation and refuses a normalized namespace collision', async () => {
	const { plugin, app } = fixture();
	const first = openCodeContext(app);
	await plugin.setup(first.context);
	const { name, launch } = onlyServer(first.servers);
	for (const existing of [name, name.replace('_', '.')]) {
		const { context, servers } = openCodeContext(app);
		servers.set(existing, launch);
		const dispose = await plugin.setup(context);
		await dispose?.();
		expect([...servers]).toEqual([[existing, launch]]);
	}
});

it('never replaces a disabled or unfamiliar server', async () => {
	const { plugin, app } = fixture();
	for (const existing of [{ disabled: true }, { type: 'remote' }, null]) {
		const { context, servers } = openCodeContext(app, existing);
		await plugin.setup(context);
		expect(servers.size).toBe(0);
	}
});

it('retires the activation when replay encounters a collision, even after it clears', async () => {
	const { plugin, app } = fixture();
	const host = openCodeContext(app);
	const transform = host.context.mcp.transform.bind(host.context.mcp);
	let replay: Parameters<typeof transform>[0] | undefined;
	host.context.mcp.transform = (edit) => {
		replay = edit;
		return transform(edit);
	};
	await plugin.setup(host.context);
	if (!replay) throw new Error('Missing registration.');
	const original = onlyServer(host.servers);
	host.servers.clear();
	host.servers.set('lore', original.launch);
	await transform(replay);
	expect([...host.servers.keys()]).toEqual(['lore']);
	host.servers.clear();
	await transform(replay);
	expect(host.servers.size).toBe(0);
});

it('removes installed guards on partial setup failure without exposing host details', async () => {
	const { plugin, app } = fixture();
	const host = openCodeContext(app);
	host.context.mcp.transform = () => Promise.reject(new Error('private details'));
	await expect(plugin.setup(host.context)).rejects.toThrow(/^Lore registration failed\.$/);
	expect(host.filters.size).toBe(0);
	expect(host.tools()).toBeUndefined();
	expect(host.servers.size).toBe(0);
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
