import { SERVER_INFO } from '../version.ts';
import type { McpContext } from './types.ts';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;

/** Advertise the bound project's current categories, independently of client registration. */
export function initialize(context: McpContext, requested: unknown) {
	const version = PROTOCOL_VERSIONS.find((supported) => requested === supported);
	const names = context.categories().map(({ name, docCount }) => `${name} (${docCount})`);
	return {
		protocolVersion: version ?? PROTOCOL_VERSIONS[0],
		capabilities: { tools: {}, prompts: {} },
		serverInfo: SERVER_INFO,
		instructions: [
			`Lore serves one local documentation project in ${context.readOnly ? 'read-only' : 'read-write'} mode.`,
			`Live categories: ${names.join(', ') || 'none'}.`,
			'Use describe_docs for category descriptions, limits, ADR numbering and authoring conventions.',
		].join(' '),
	};
}
