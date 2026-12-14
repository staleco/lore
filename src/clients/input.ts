import { addAbortSignal, type Readable } from 'node:stream';
import { parseConfiguration } from '../configuration/json.ts';
import type { ConnectionState } from '../diagnostics/types.ts';

export const CLIENT_BYTES = 1024 * 1024;
const INPUT_TIMEOUT_MS = 5000;

/** Only file formats that explicitly support comments may opt in to JSONC. */
export function parseClientJson(bytes: Buffer, jsonc = false): unknown {
	return parseConfiguration(bytes, CLIENT_BYTES, jsonc);
}

/** Read one strict JSON value through EOF. The caller owns the client-specific schema. */
export async function readClientJson(input: Readable, signal: AbortSignal): Promise<unknown> {
	const bytes = Buffer.alloc(CLIENT_BYTES);
	let size = 0;
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(INPUT_TIMEOUT_MS)]);
	for await (const chunk of addAbortSignal(deadline, input)) {
		if (!Buffer.isBuffer(chunk) || size + chunk.length > CLIENT_BYTES)
			throw new Error('Invalid client input.');
		size += chunk.copy(bytes, size);
	}
	return parseClientJson(bytes.subarray(0, size));
}

/** Distinguish missing evidence from malformed input without returning raw client data. */
export async function readSnapshot(
	input: Readable | undefined,
	signal: AbortSignal,
	parse: (value: unknown) => ConnectionState,
) {
	if (!input) return { connection: 'unknown', snapshot: 'not supplied' } as const;
	try {
		const value = await readClientJson(input, signal);
		return { connection: parse(value), snapshot: 'supplied' } as const;
	} catch {
		return { connection: 'unknown', snapshot: 'invalid' } as const;
	}
}
