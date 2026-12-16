import type { LocalLocation } from './workspace.ts';

const MAX_SESSIONS = 64;
const EVENTS = ['session.created', 'session.moved', 'session.archived', 'session.deleted'] as const;

export interface SessionEvent {
	readonly type: (typeof EVENTS)[number];
	readonly data: {
		readonly sessionID: string;
		readonly location?: LocalLocation;
		readonly parentID?: string;
	};
}

export interface Events {
	subscribe(options: { types: typeof EVENTS; signal: AbortSignal }): AsyncIterable<SessionEvent>;
}

export function local(location: LocalLocation | undefined, directory: string) {
	return location?.directory === directory && location.workspaceID === undefined;
}

/** Only creation observed by this activation can admit a session. A lookup cannot admit a resume. */
export function conversations(events: Events, directory: string) {
	const lifetime = new AbortController();
	const { signal } = lifetime;
	const sessions = new Map<string, AbortController>();

	function retire(id: string) {
		const session = sessions.get(id);
		sessions.delete(id);
		session?.abort();
	}

	function revoke() {
		lifetime.abort();
		for (const id of sessions.keys()) retire(id);
	}

	async function observe() {
		for await (const { type, data } of events.subscribe({ types: EVENTS, signal })) {
			if (signal.aborted) return;
			const { sessionID, location, parentID } = data;
			if (type !== 'session.created' || sessions.has(sessionID)) {
				retire(sessionID);
				continue;
			}
			if (parentID !== undefined || !local(location, directory) || !sessionID.trim()) continue;
			if (sessions.size < MAX_SESSIONS) sessions.set(sessionID, new AbortController());
		}
	}

	// Losing the feed invalidates every outstanding observation, even on a clean EOF.
	void observe().then(revoke, revoke);
	return { signal, revoke, retire, active: (id: string) => sessions.get(id)?.signal };
}
