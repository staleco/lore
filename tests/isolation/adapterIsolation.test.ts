import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openCodePlugin } from '../../src/clients/opencode/plugin.ts';
import { MCP_ENTRYPOINT } from '../../src/diagnostics/installation.ts';
import { linkRepository, unlinkRepository } from '../../src/registry/repositories.ts';
import { updateRegistry } from '../../src/registry/storage.ts';
import { catalog, initialize, mcpProcess, payload } from '../helpers/mcpProcess.ts';
import { captureTool, onlyServer, openCodeContext } from '../helpers/openCodeContext.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

it('returns no frames and redacts malformed expectations', async () => {
	const { home, nested } = syntheticWorkspace();
	const args = ['--workspace', nested, '--read-only', '--expect-binding', 'private-value'];
	const server = mcpProcess(args, MCP_ENTRYPOINT, home);
	server.send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
	expect(await server.finish()).toEqual({
		code: 1,
		stderr: '[lore] Use a valid --expect-binding with --workspace and --read-only.\n',
	});
});

function fixture() {
	const workspace = syntheticWorkspace();
	const { home, config } = workspace;
	const plugin = openCodePlugin({ node: process.execPath, server: MCP_ENTRYPOINT, config });
	async function capture(directory: string) {
		const { context, servers } = openCodeContext(directory);
		await plugin.setup(context);
		const { launch } = onlyServer(servers);
		const [node, script, ...args] = launch.command;
		expect(node).toBe(process.execPath);
		expect(script).toBe(MCP_ENTRYPOINT);
		expect(launch.environment.XDG_CONFIG_HOME).toBe(config);
		return () => mcpProcess(args, script, home);
	}
	return { ...workspace, capture };
}

type Launch = () => ReturnType<typeof mcpProcess>;

function captureRead(
	host: ReturnType<typeof openCodeContext>,
	connections: Map<string, ReturnType<typeof mcpProcess>>,
	delay?: (content: unknown) => Promise<void>,
) {
	const { name } = onlyServer(host.servers);
	return captureTool(host.tools(), name, {
		name: 'read_doc',
		options: { namespace: name },
		async execute(_, context) {
			if (host.check(`${name}_read_doc`, context) !== 'allow') throw new Error('Denied.');
			const connection = connections.get(name);
			if (!connection) throw new Error('Missing connection.');
			const result = payload(await connection.call('read_doc', { path: 'common.md' }));
			await delay?.(result.content);
			return result.content;
		},
	});
}

it('keeps captured tool lookups and delayed replies away from a replacement registration', async () => {
	const { config, home, app, atlas, meridian, directory } = syntheticWorkspace();
	const plugin = openCodePlugin({ node: process.execPath, server: MCP_ENTRYPOINT, config });
	const host = openCodeContext(app);
	const session = { id: 'call', agent: 'agent', messageID: 'message', sessionID: 'original' };
	const input = { path: 'common.md' };
	atlas.seed(input.path, 'Atlas');
	meridian.seed(input.path, 'Meridian');
	const first = await plugin.setup(host.context);
	if (!first) throw new Error('Missing Atlas registration.');
	await host.create(session.sessionID);
	const { name, launch } = onlyServer(host.servers);
	const old = mcpProcess(launch.command.slice(2), MCP_ENTRYPOINT, home);
	await initialize(old);
	const connections = new Map([[name, old]]);
	const replied = Promise.withResolvers<unknown>();
	const delivery = Promise.withResolvers<void>();
	const read = captureRead(host, connections, (content) => {
		replied.resolve(content);
		return delivery.promise;
	});
	const call = { ...session, signal: new AbortController().signal };
	const pending = read(input, call);
	expect(await Promise.race([replied.promise, pending])).toBe('Atlas');
	await first();
	delivery.resolve();
	await expect(pending).rejects.toThrow(/^Lore tool unavailable/);
	expect(await old.finish()).toEqual({ code: 0, stderr: '' });
	connections.delete(name);
	unlinkRepository(directory, app);
	linkRepository(directory, 'meridian', app);
	const second = await plugin.setup(host.context);
	expect(host.servers.has(name)).toBe(false);
	const fresh = onlyServer(host.servers);
	const server = mcpProcess(fresh.launch.command.slice(2), MCP_ENTRYPOINT, home);
	await initialize(server);
	connections.set(fresh.name, server);
	const current = captureRead(host, connections);
	await host.create('new');
	const next = { ...call, sessionID: 'new' };
	await expect(read(input, next)).rejects.toThrow(/^Lore tool unavailable/);
	await expect(current(input, call)).rejects.toThrow(/^Lore tool unavailable/);
	expect(await current(input, next)).toBe('Meridian');
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	await second?.();
}, 15_000);

async function denied(launch: Launch) {
	const server = launch();
	server.send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
	// finish requires EOF without any response, including an initialization error frame.
	expect(await server.finish()).toEqual({
		code: 1,
		stderr:
			'[lore] Cannot bind workspace. Check lore status --workspace and the requested access mode.\n',
	});
}

async function read(launch: Launch) {
	const server = launch();
	await initialize(server);
	const result = payload(await server.call('read_doc', { path: 'common.md' }));
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	return result.content;
}

it('rejects old and not-yet-started Atlas launches after relinking to Meridian', async () => {
	const { capture, app, nested, tree, atlas, meridian, directory } = fixture();
	atlas.seed('common.md', 'Atlas');
	meridian.seed('common.md', 'Meridian');
	const retry = await capture(nested);
	const pending = await capture(nested);
	const independent = await capture(tree);
	expect(await read(retry)).toBe('Atlas');
	unlinkRepository(directory, app);
	await denied(retry);
	linkRepository(directory, 'meridian', app);
	await denied(retry);
	await denied(pending);
	expect(await read(independent)).toBe('Meridian');
	expect(await read(await capture(nested))).toBe('Meridian');
}, 20_000);

it('allows retries after document edits and unrelated registry changes', async () => {
	const { capture, nested, tree, atlas, directory } = fixture();
	atlas.seed('common.md', 'first');
	const retry = await capture(nested);
	expect(await read(retry)).toBe('first');
	atlas.seed('common.md', 'second');
	unlinkRepository(directory, tree);
	expect(await read(retry)).toBe('second');
}, 10_000);

it.each(['policy', 'permissions', 'root'])(
	'refuses a changed %s at the same path',
	async (change) => {
		const { capture, app, atlas, directory } = fixture();
		const launch = await capture(app);
		if (change === 'root') {
			renameSync(atlas.docsRoot, `${atlas.docsRoot}-old`);
			mkdirSync(atlas.docsRoot);
		} else if (change === 'permissions') {
			updateRegistry(directory, (registry) => ({
				...registry,
				projects: registry.projects.map((project) => ({ ...project, readOnly: true })),
			}));
		} else {
			const policy = { ...atlas.policy, conventions: ['changed rule'] };
			writeFileSync(atlas.policyPath, JSON.stringify(policy));
		}
		await denied(launch);
		atlas.seed('common.md', 'new');
		expect(await read(await capture(app))).toBe('new');
	},
	10_000,
);

it('isolates simultaneous plugin locations even when the registry permits writes', async () => {
	const { capture, nested, tree, atlas, meridian } = fixture();
	const path = 'common.md';
	const first = atlas.seed(path, 'one');
	const second = meridian.seed(path, 'two');
	async function start(directory: string) {
		const server = (await capture(directory))();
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
