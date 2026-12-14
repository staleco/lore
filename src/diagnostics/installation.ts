import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Installation } from './types.ts';

export const MCP_ENTRYPOINT = resolve(import.meta.dirname, '../mcp/server.ts');

/** Inspect this checkout, independently of PATH, a client registration or the launch directory. */
export function installation(
	runtime = process.versions.node,
	entrypoint = MCP_ENTRYPOINT,
): Installation {
	const compatible = runtime.startsWith('24.');
	try {
		return { runtime, compatible, entrypoint: statSync(entrypoint).isFile() };
	} catch {
		return { runtime, compatible, entrypoint: false };
	}
}
