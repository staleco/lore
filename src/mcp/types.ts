import type { createDocumentEngine } from '../core/documentEngine.ts';
import type { discoverCategories } from '../core/documents/describe.ts';
import type { Policy } from '../policy/types.ts';
import type { Capture } from '../telemetry/events.ts';

/** The optional event sink has no authority to change a bound session. */
export interface McpContext {
	readonly capture?: Capture;
	readonly engine: ReturnType<typeof createDocumentEngine>;
	readonly categories: () => ReturnType<typeof discoverCategories>;
	readonly policy: Policy;
	readonly readOnly: boolean;
}

export const JSON_RPC = '2.0';
export const READ_TOOLS = Object.freeze([
	'describe_docs',
	'list_docs',
	'search_docs',
	'read_doc',
	'next_adr_number',
] as const);
export type RequestId = string | number | null;

/** Exactly one of result and error appears in a JSON-RPC response. */
export type Response = {
	readonly jsonrpc: typeof JSON_RPC;
	readonly id: RequestId;
} & (
	| { readonly result: unknown }
	| { readonly error: { readonly code: number; readonly message: string } }
);

/** MCP tool failures are successful JSON-RPC responses with an explicit error marker. */
export interface ToolResult {
	readonly content: readonly [{ readonly type: 'text'; readonly text: string }];
	readonly isError?: true;
}
