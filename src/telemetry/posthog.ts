import { SERVER_INFO } from '../version.ts';
import type { ProductEvent } from './events.ts';

const ENDPOINT = 'https://us.i.posthog.com/batch/';
const TIMEOUT_MS = 500;

/** Select fields explicitly, even when a structurally compatible object has extra properties. */
function details(item: ProductEvent) {
	switch (item.event) {
		case 'lore_command_executed':
			return {
				command: item.command,
				action: item.action,
				outcome: item.outcome,
				duration_ms: item.duration_ms,
			};
		case 'lore_mcp_tool_called':
			return { tool: item.tool, outcome: item.outcome, duration_ms: item.duration_ms };
		case 'lore_mcp_session_started':
			return { client: item.client };
		case 'lore_tui_launched':
			return { mode: item.mode };
		case 'lore_skill_used':
			return { skill: item.skill };
		case 'lore_operation_failed':
			return { category: item.category };
		case 'lore_project_registered':
		case 'lore_repository_linked':
			return {};
	}
}

export function anonymousEvent(item: ProductEvent, id: string) {
	return {
		event: item.event,
		distinct_id: id,
		timestamp: new Date().toISOString(),
		properties: {
			$process_person_profile: false,
			$geoip_disable: true,
			lore_version: SERVER_INFO.version,
			os: process.platform,
			arch: process.arch,
			interface: item.interface,
			...details(item),
		},
	};
}

/** One attempt, no redirects, no pooled socket and no response content retained. */
export async function sendBatch(
	token: string,
	batch: readonly ReturnType<typeof anonymousEvent>[],
) {
	// Short-lived commands without telemetry never need to load the HTTPS client.
	const { request } = await import('node:https');
	return new Promise<void>((resolve) => {
		const req = request(ENDPOINT, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			agent: false,
		});
		const deadline = setTimeout(finish, TIMEOUT_MS);
		function finish() {
			clearTimeout(deadline);
			req.destroy();
			resolve();
		}
		req.once('socket', (socket) => socket.unref());
		req.once('error', finish);
		req.once('response', (response) => {
			response.destroy();
			finish();
		});
		req.end(JSON.stringify({ api_key: token, batch }));
	});
}
