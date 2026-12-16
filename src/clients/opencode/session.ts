import { READ_TOOLS } from '../../mcp/types.ts';
import { conversations, local, type Events } from './conversations.ts';
import { SERVER_NAME } from './launch.ts';
import type { LocalLocation } from './workspace.ts';

const MAX_PENDING = 8;
const CALL_MS = 30_000;

interface Call {
	readonly sessionID: string;
	readonly agent: string;
	readonly messageID: string;
	readonly id: string;
	readonly signal: AbortSignal;
}

interface Session {
	readonly id: string;
	readonly location: LocalLocation;
	readonly parentID?: string;
	readonly fork?: unknown;
	readonly time?: { readonly archived?: number };
}

interface Evaluation {
	readonly action: string;
	readonly sessionID: string;
	readonly agent?: string;
	readonly source?: { type: string; messageID: string; id: string };
	effect: 'allow' | 'ask' | 'deny';
}

interface Request {
	readonly sessionID: string;
	readonly tools: Record<string, unknown>;
}

type Execute = (input: unknown, call: Call) => Promise<unknown>;

interface Tool {
	readonly name: string;
	readonly options?: { readonly namespace?: string };
	execute: Execute;
}

interface ToolEditor {
	update(id: string, change: (tool: Tool) => void): void;
}

export interface Registration {
	dispose(): Promise<void>;
}

export interface SessionHost {
	readonly location: LocalLocation;
	readonly event: Events;
	readonly session: {
		get(input: { sessionID: string }, options: { signal: AbortSignal }): Promise<Session>;
		hook(
			name: 'context' | 'generate' | 'compaction',
			check: (request: Request) => void,
		): Promise<Registration>;
	};
	readonly permission: {
		hook(name: 'evaluate', check: (event: Evaluation) => void): Promise<Registration>;
		assert(input: {
			action: string;
			sessionID: string;
			agent: string;
			resources: string[];
			source: { type: 'tool'; messageID: string; id: string };
		}): Promise<void>;
	};
	readonly tool: {
		transform(edit: (editor: ToolEditor) => void): Promise<Registration>;
	};
}

function unavailable(): never {
	throw new Error('Lore tool unavailable for this session.');
}

/** Observations can veto a call, never select another workspace or enable a write. */
async function checkSession(
	host: SessionHost,
	directory: string,
	call: Call,
	retire: (id: string) => void,
) {
	const { sessionID, signal } = call;
	signal.throwIfAborted();
	const session = await host.session.get({ sessionID }, { signal }).catch(() => undefined);
	signal.throwIfAborted();
	if (
		session?.id !== sessionID ||
		session.parentID !== undefined ||
		session.fork !== undefined ||
		session.time?.archived !== undefined ||
		!local(session.location, directory) ||
		!local(host.location, directory)
	) {
		retire(sessionID);
		unavailable();
	}
}

/** Preserve the old permission check alongside the host's generated action. */
function checkPermission(host: SessionHost, tool: string, call: Call) {
	call.signal.throwIfAborted();
	const { sessionID, agent, messageID, id } = call;
	if (!agent?.trim() || !messageID?.trim() || !id?.trim()) unavailable();
	return host.permission.assert({
		action: `${SERVER_NAME}_${tool}`,
		resources: ['*'],
		sessionID,
		agent,
		source: { type: 'tool', messageID, id },
	});
}

/** A missing or late tool transform must not bypass the wrapper via the host's MCP executor. */
function dispatchGate(name: string) {
	const executing = new Map<Call, string>();
	function evaluate(event: Evaluation) {
		if (!event.action.startsWith(`${name}_`)) return;
		const { source } = event;
		for (const [call, action] of executing) {
			if (
				action === event.action &&
				!call.signal.aborted &&
				call.sessionID === event.sessionID &&
				call.agent === event.agent &&
				source?.type === 'tool' &&
				source.messageID === call.messageID &&
				source.id === call.id
			) {
				executing.delete(call);
				return;
			}
		}
		event.effect = 'deny';
	}
	return { executing, evaluate };
}

function bounded(active: (id: string) => AbortSignal | undefined) {
	let pending = 0;
	return (execute: Execute): Execute => {
		return async (input, context) => {
			const lifetime = active(context.sessionID);
			if (!lifetime || pending >= MAX_PENDING) unavailable();
			const signal = AbortSignal.any([lifetime, context.signal, AbortSignal.timeout(CALL_MS)]);
			const stopped = Promise.withResolvers<never>();
			const stop = () => stopped.reject(new Error('Call stopped.'));
			signal.addEventListener('abort', stop, { once: true });
			try {
				signal.throwIfAborted();
				pending++;
				// A non-cooperative host still occupies its slot until it settles.
				const work = execute(input, { ...context, signal }).finally(() => pending--);
				const result = await Promise.race([work, stopped.promise]);
				signal.throwIfAborted();
				return result;
			} catch {
				unavailable();
			} finally {
				signal.removeEventListener('abort', stop);
			}
		};
	};
}

/** One lifetime for all snapshots of this activation, including callbacks retained after disposal. */
export function sessionTools(host: SessionHost, directory: string, name: string) {
	const sessions = conversations(host.event, directory);
	const guard = bounded(sessions.active);
	const { executing, evaluate } = dispatchGate(name);
	const check = (call: Call) => checkSession(host, directory, call, sessions.retire);

	function checked(tool: string, execute: Execute): Execute {
		return guard(async (input, call) => {
			await check(call);
			await checkPermission(host, tool, call);
			await check(call);
			call.signal.throwIfAborted();
			executing.set(call, `${name}_${tool}`);
			try {
				const result = await execute(input, call);
				if (executing.has(call)) unavailable();
				await check(call);
				return result;
			} finally {
				executing.delete(call);
			}
		});
	}

	function edit(editor: ToolEditor) {
		for (const tool of READ_TOOLS) {
			editor.update(`${name}_${tool}`, (entry) => {
				if (entry.options?.namespace !== name || entry.name !== tool) return;
				entry.execute = checked(tool, entry.execute);
			});
		}
	}

	function filter(request: Request) {
		if (sessions.active(request.sessionID)) return;
		for (const tool of READ_TOOLS) delete request.tools[`${name}_${tool}`];
	}

	return { edit, evaluate, filter, signal: sessions.signal, revoke: sessions.revoke };
}
