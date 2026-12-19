import { expect, it, vi } from 'vitest';
import {
	captureTool,
	onlyServer,
	openCodeContext,
} from '../../../tests/helpers/openCodeContext.ts';
import { syntheticWorkspace } from '../../../tests/helpers/syntheticWorkspace.ts';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import { READ_TOOLS } from '../../mcp/types.ts';
import { openCodePlugin } from './plugin.ts';
import type { SessionHost } from './session.ts';

const INPUT = { path: 'common.md' };
const DENIED = /^Lore tool unavailable for this session\.$/;

function caller() {
	const controller = new AbortController();
	const call = {
		sessionID: 'session',
		agent: 'agent',
		messageID: 'message',
		id: 'call',
		signal: controller.signal,
	};
	return { controller, call };
}

async function setup() {
	const { config, nested, tree } = syntheticWorkspace();
	const plugin = openCodePlugin({ config, node: process.execPath, server: MCP_ENTRYPOINT });
	const host = openCodeContext(nested);
	const { context, servers, tools } = host;
	const permission = vi.spyOn(context.permission, 'assert');
	const lookup = vi.spyOn(context.session, 'get');
	const dispose = await plugin.setup(context);
	if (!dispose) throw new Error('Expected a registration.');
	const { name } = onlyServer(servers);
	const execute = vi.fn<() => Promise<string>>().mockResolvedValue('Atlas');
	const capture = (tool = 'read_doc') =>
		captureTool(tools(), name, {
			name: tool,
			options: { namespace: name },
			execute(_, context) {
				if (host.check(`${name}_${tool}`, context) !== 'allow') throw new Error('Denied.');
				return execute();
			},
		});
	const client = caller();
	await host.create(client.call.sessionID);
	return { name, tree, nested, permission, lookup, dispose, execute, capture, host, ...client };
}

it('guards all five reads, retains the original permission action and leaves other tools alone', async () => {
	const { capture, execute, call, permission, host, name } = await setup();
	for (const tool of READ_TOOLS) {
		expect(await capture(tool)(INPUT, call)).toBe('Atlas');
		expect(permission).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: `lore_${tool}`, sessionID: call.sessionID }),
		);
	}
	expect(execute).toHaveBeenCalledTimes(5);
	const other = { name: 'read_doc', options: { namespace: 'other' }, execute };
	expect(captureTool(host.tools(), name, other)).toBe(execute);
	expect(host.check('other_read_doc', call)).toBe('allow');
	expect(host.check(`${name}_read_doc`, call)).toBe('deny');
	await expect(capture()(INPUT, { ...call, id: '' })).rejects.toThrow(DENIED);
	expect(permission).toHaveBeenCalledTimes(5);
	permission.mockRejectedValueOnce(new Error('private reason'));
	await expect(capture()(INPUT, call)).rejects.toThrow(DENIED);
	expect(execute).toHaveBeenCalledTimes(5);
});

it('denies another location, remote, child, fork, missing or mismatched session before access', async () => {
	const { capture, execute, call, lookup, nested, tree, host } = await setup();
	const session = { id: call.sessionID, location: { directory: nested } };
	const invalid: Awaited<ReturnType<SessionHost['session']['get']>>[] = [
		{ ...session, location: { directory: tree } },
		{ ...session, location: { directory: nested, workspaceID: 'remote' } },
		{ ...session, id: 'other' },
		{ ...session, parentID: 'parent' },
		{ ...session, fork: {} },
	];
	const read = capture();
	for (const [index, observed] of invalid.entries()) {
		const sessionID = `session-${index}`;
		await host.create(sessionID);
		lookup.mockResolvedValueOnce({
			...observed,
			id: observed.id === 'other' ? 'other' : sessionID,
		});
		await expect(read(INPUT, { ...call, sessionID })).rejects.toThrow(DENIED);
		await expect(read(INPUT, { ...call, sessionID })).rejects.toThrow(DENIED);
	}
	lookup.mockRejectedValueOnce(new Error('private identity'));
	await expect(read(INPUT, call)).rejects.toThrow(DENIED);
	expect(lookup).toHaveBeenCalledTimes(invalid.length + 1);
	expect(execute).not.toHaveBeenCalled();
});

it('rechecks the location after permission and after a successful read', async () => {
	const { capture, lookup, tree, call, execute, permission, host } = await setup();
	const moved = { id: call.sessionID, location: { directory: tree } };
	permission.mockImplementationOnce(() => {
		lookup.mockResolvedValueOnce(moved);
		return Promise.resolve();
	});
	const read = capture();
	await expect(read(INPUT, call)).rejects.toThrow(DENIED);
	expect(execute).not.toHaveBeenCalled();
	await host.create('second');
	execute.mockImplementationOnce(() => {
		lookup.mockResolvedValueOnce({ ...moved, id: 'second' });
		return Promise.resolve('private reply');
	});
	await expect(read(INPUT, { ...call, sessionID: 'second' })).rejects.toThrow(DENIED);
	expect(execute).toHaveBeenCalledOnce();
});

it.each(['dispose', 'abort', 'move', 'EOF'])(
	'withholds pending replies on %s without waiting for the host',
	async (stop) => {
		const { capture, execute, dispose, controller, call, host } = await setup();
		const started = Promise.withResolvers<void>();
		const reply = Promise.withResolvers<string>();
		execute.mockImplementationOnce(() => {
			started.resolve();
			return reply.promise;
		});
		const read = capture();
		const pending = read(INPUT, call);
		await started.promise;
		if (stop === 'dispose') await dispose();
		else if (stop === 'move') await host.emit('session.moved', { sessionID: call.sessionID });
		else if (stop === 'EOF') host.close();
		else controller.abort(new Error('private reason'));
		await expect(pending).rejects.toThrow(DENIED);
		reply.resolve('private reply');
		if (stop !== 'abort') await expect(read(INPUT, caller().call)).rejects.toThrow(DENIED);
		else expect(await read(INPUT, caller().call)).toBe('Atlas');
	},
);

it('bounds pending work even when the underlying executor ignores cancellation', async () => {
	const { capture, execute, call, controller } = await setup();
	const read = capture();
	const reply = Promise.withResolvers<string>();
	const started = Promise.withResolvers<void>();
	execute.mockImplementation(() => {
		if (execute.mock.calls.length === 8) started.resolve();
		return reply.promise;
	});
	const calls = Array.from({ length: 8 }, () => read(INPUT, call));
	await started.promise;
	controller.abort();
	await Promise.all(calls.map((work) => expect(work).rejects.toThrow(DENIED)));
	await expect(read(INPUT, caller().call)).rejects.toThrow(DENIED);
	reply.resolve('private reply');
	expect(execute).toHaveBeenCalledTimes(8);
});

it('filters only this activation from unobserved, moved, archived and deleted sessions', async () => {
	const { host, capture, name, call, execute, tree, dispose } = await setup();
	const read = capture();
	const id = `${name}_read_doc`;
	function definitions(sessionID: string) {
		const tools = { [id]: {}, other: {} };
		for (const filter of host.filters.values()) filter({ sessionID, tools });
		return tools;
	}
	expect(host.filters.size).toBe(3);
	expect(definitions(call.sessionID)).toHaveProperty(id);
	await host.emit('session.created', { sessionID: 'away', location: { directory: tree } });
	for (const sessionID of ['resumed', 'away']) {
		expect(definitions(sessionID)).toEqual({ other: {} });
		await expect(read(INPUT, { ...call, sessionID })).rejects.toThrow(DENIED);
	}
	for (const type of ['session.moved', 'session.archived', 'session.deleted'] as const) {
		const sessionID = `new-${type}`;
		await host.create(sessionID);
		expect(definitions(sessionID)).toHaveProperty(id);
		await host.emit(type, { sessionID });
		expect(definitions(sessionID)).toEqual({ other: {} });
		await expect(read(INPUT, { ...call, sessionID })).rejects.toThrow(DENIED);
	}
	expect(execute).not.toHaveBeenCalled();
	expect(await read(INPUT, call)).toBe('Atlas');
	await dispose();
	expect(host.filters.size).toBe(0);
});

it('requires the generated permission check for the exact call and consumes it once', async () => {
	const { host, call, name } = await setup();
	const action = `${name}_read_doc`;
	const read = captureTool(host.tools(), name, {
		name: 'read_doc',
		options: { namespace: name },
		execute(_, context) {
			expect(host.check(action, { ...context, id: 'other' })).toBe('deny');
			expect(host.check(action, { ...context, sessionID: 'other' })).toBe('deny');
			expect(host.check(action, context)).toBe('allow');
			expect(host.check(action, context)).toBe('deny');
			return Promise.resolve('permitted');
		},
	});
	expect(await read(INPUT, call)).toBe('permitted');
	const unchecked = captureTool(host.tools(), name, {
		name: 'read_doc',
		options: { namespace: name },
		execute: () => Promise.resolve('unchecked'),
	});
	await expect(unchecked(INPUT, call)).rejects.toThrow(DENIED);
});

it.each(['delete', 'dispose'] as const)(
	'cuts off one activation on %s mid-call while a concurrent activation completes uninterrupted',
	async (stop) => {
		const atlas = await setup();
		const meridian = await setup();
		const atlasRead = atlas.capture();
		const meridianRead = meridian.capture();

		const atlasStarted = Promise.withResolvers<void>();
		const atlasReply = Promise.withResolvers<string>();
		const meridianStarted = Promise.withResolvers<void>();
		const meridianReply = Promise.withResolvers<string>();

		atlas.execute.mockImplementation(() => {
			atlasStarted.resolve();
			return atlasReply.promise;
		});
		meridian.execute.mockImplementationOnce(() => {
			meridianStarted.resolve();
			return meridianReply.promise;
		});
		meridian.execute.mockResolvedValue('Meridian-next');

		const atlasPending = atlasRead(INPUT, atlas.call);
		const meridianPending = meridianRead(INPUT, meridian.call);
		await Promise.all([atlasStarted.promise, meridianStarted.promise]);

		if (stop === 'delete')
			await atlas.host.emit('session.deleted', { sessionID: atlas.call.sessionID });
		else await atlas.dispose();

		await expect(atlasPending).rejects.toThrow(DENIED);
		atlasReply.resolve('late-atlas');
		meridianReply.resolve('Meridian-live');

		expect(await meridianPending).toBe('Meridian-live');
		expect(await meridianRead(INPUT, meridian.call)).toBe('Meridian-next');
		await meridian.dispose();
	},
);
