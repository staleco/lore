import type { SessionEvent } from '../../src/clients/opencode/conversations.ts';
import type { localLaunch } from '../../src/clients/opencode/launch.ts';
import type { openCodePlugin } from '../../src/clients/opencode/plugin.ts';

type Context = Parameters<ReturnType<typeof openCodePlugin>['setup']>[0];
type EditTools = Parameters<Context['tool']['transform']>[0];
type Editor = Parameters<EditTools>[0];
type Tool = Parameters<Parameters<Editor['update']>[1]>[0];
type Launch = ReturnType<typeof localLaunch>;
type Evaluate = Parameters<Context['permission']['hook']>[1];
type Filter = Parameters<Context['session']['hook']>[1];

function registration(cleanup: () => void) {
	return Promise.resolve({ dispose: () => Promise.resolve(cleanup()) });
}

function eventFeed(directory: string) {
	let next = Promise.withResolvers<IteratorResult<SessionEvent>>();
	function close() {
		next.resolve({ done: true, value: undefined });
	}
	const event: Context['event'] = {
		subscribe({ signal }) {
			next = Promise.withResolvers();
			signal.addEventListener('abort', close, { once: true });
			return { [Symbol.asyncIterator]: () => ({ next: () => next.promise }) };
		},
	};
	async function emit(type: SessionEvent['type'], data: SessionEvent['data']) {
		next.resolve({ done: false, value: { type, data } });
		next = Promise.withResolvers();
		await Promise.resolve();
	}
	const create = (sessionID: string) =>
		emit('session.created', { sessionID, location: { directory } });
	return { event, emit, create, close };
}

function sessionHooks(directory: string) {
	const filters = new Map<string, Filter>();
	let evaluate: Evaluate | undefined;
	const session: Context['session'] = {
		get: ({ sessionID }) => Promise.resolve({ id: sessionID, location: { directory } }),
		hook(name, callback) {
			filters.set(name, callback);
			return registration(() => filters.delete(name));
		},
	};
	const permission: Context['permission'] = {
		assert: () => Promise.resolve(),
		hook(_, callback) {
			evaluate = callback;
			return registration(() => {
				evaluate = undefined;
			});
		},
	};
	function check(action: string, call: Parameters<Tool['execute']>[1]) {
		const { sessionID, agent, messageID, id } = call;
		const source = { type: 'tool', messageID, id };
		const input: Parameters<Evaluate>[0] = { action, sessionID, agent, source, effect: 'allow' };
		if (!evaluate) throw new Error('Missing permission hook.');
		evaluate(input);
		return input.effect;
	}
	return { session, permission, filters, check };
}

export function onlyServer(servers: ReadonlyMap<string, Launch>) {
	const entry = servers.entries().next().value;
	if (!entry || servers.size !== 1) throw new Error('Expected one registration.');
	const [name, launch] = entry;
	return { name, launch };
}

/** Simulate a request snapshot taken after OpenCode adds its MCP executors. */
export function captureTool(edit: EditTools | undefined, server: string, tool: Tool) {
	const draft = { ...tool };
	if (!edit) throw new Error('Missing tool transform.');
	edit({
		update(id, change) {
			if (id === `${server}_${tool.name}`) change(draft);
		},
	});
	return draft.execute;
}

/** One in-memory editor per location. It never starts commands or loads client settings. */
export function openCodeContext(directory: string, existing?: unknown) {
	const servers = new Map<string, Launch>();
	const feed = eventFeed(directory);
	const hooks = sessionHooks(directory);
	let editTools: EditTools | undefined;
	const context: Context = {
		app: { version: '2.5.1' },
		location: { directory },
		event: feed.event,
		session: hooks.session,
		permission: hooks.permission,
		tool: {
			transform(edit) {
				editTools = edit;
				return registration(() => {
					editTools = undefined;
				});
			},
		},
		mcp: {
			transform(edit) {
				const added: string[] = [];
				edit({
					list: () => (existing === undefined ? [...servers] : [['lore', existing], ...servers]),
					set: (name, value) => {
						added.push(name);
						servers.set(name, value);
					},
				});
				return registration(() => {
					for (const name of added) servers.delete(name);
				});
			},
		},
	};
	return { context, servers, tools: () => editTools, ...feed, ...hooks };
}
