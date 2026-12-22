import { statSync } from 'node:fs';
import { RUNTIME } from '../runtime.ts';
import type { Installation } from './types.ts';

export const MCP_ENTRYPOINT = RUNTIME.server;

/** Inspect this installation independently of PATH, client registrations or the launch directory. */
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
