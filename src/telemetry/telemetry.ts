import { randomUUID } from 'node:crypto';
import { telemetrySettings } from './config.ts';
import type { Capture } from './events.ts';
import { anonymousEvent, sendBatch } from './posthog.ts';

const MAX_BATCH = 32;
const FLUSH_MS = 1000;

/** A collector belongs to one invocation or bound server, never a project or workstation. */
export function createTelemetry(env: NodeJS.ProcessEnv) {
	try {
		const { token } = telemetrySettings(env);
		if (!token) return;
		return collector(token, randomUUID());
	} catch {
		// Unreadable preferences or unavailable randomness must never enable collection.
		return;
	}
}

function collector(token: string, id: string) {
	const pending: ReturnType<typeof anonymousEvent>[] = [];
	let started = false;
	let timer: NodeJS.Timeout | undefined;
	let sending: Promise<void> | undefined;

	function flush() {
		clearTimeout(timer);
		timer = undefined;
		if (sending || !pending.length) return;
		sending = sendBatch(token, pending.splice(0))
			.catch(() => {
				// Delivery is best effort. Never log the request, retry, or fail a Lore operation.
			})
			.finally(() => {
				sending = undefined;
			});
	}

	const capture: Capture = (item) => {
		if (pending.length >= MAX_BATCH) return;
		if (item.event === 'lore_mcp_session_started') {
			if (started) return;
			started = true;
		}
		pending.push(anonymousEvent(item, id));
		timer ??= setTimeout(flush, FLUSH_MS).unref();
	};

	async function close() {
		clearTimeout(timer);
		await sending;
		flush();
		await sending;
	}

	return { capture, close };
}
