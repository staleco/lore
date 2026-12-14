import { JSON_RPC, type RequestId, type Response } from './types.ts';

const FAILURES = {
	parse: { code: -32700, message: 'Invalid JSON frame.' },
	oversize: { code: -32600, message: 'Request exceeds the frame limit.' },
	request: { code: -32600, message: 'Invalid JSON-RPC request.' },
	method: { code: -32601, message: 'Method not found.' },
	params: { code: -32602, message: 'Invalid method parameters.' },
	internal: { code: -32603, message: 'Unable to complete the request.' },
} as const;

/** Protocol errors contain neither original request data nor exception details. */
export function failure(kind: keyof typeof FAILURES, id: RequestId = null): Response {
	return { jsonrpc: JSON_RPC, id, error: FAILURES[kind] };
}

// The engine throws ordinary errors. Expose only known safe messages, never arbitrary causes.
const SAFE_ERRORS = new Set([
	'Document path is not allowed.',
	'Expected a category.',
	'Search query must be non-empty.',
	'Unsafe document target.',
	'Unsafe or missing document directory.',
	'Expected a relative path.',
	'Document not found.',
	'Document exceeds byte limit.',
	'Edited document exceeds byte limit.',
	'Invalid UTF-8 document.',
	'Document already exists. Explicit overwrite required.',
	'Edit conflict.',
	'Overwrite conflict.',
	'Target text not found.',
	'Invalid line range.',
	'Provide exactly one of path or adrNumber.',
	'Invalid ADR number.',
	'ADR not found.',
	'Multiple files matched the ADR number.',
	'Decision number space exhausted.',
	'Documentation root changed. Rebind the project.',
]);

/** Keep actionable domain failures separate from private filesystem and process details. */
export function documentError(error: unknown): string {
	if (error instanceof Error) {
		if (SAFE_ERRORS.has(error.message)) return error.message;
		if (/^Target matched \d+ times\. Explicit replaceAll required\.$/.test(error.message)) {
			return 'Ambiguous edit target. Use a unique target or explicit replaceAll.';
		}
	}
	return 'Document operation failed. Check the project, path and access policy.';
}
