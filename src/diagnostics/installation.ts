import { realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createProjectSession } from '../projects/projectSession.ts';
import type { BindingState, Installation, ProbeBinding } from './types.ts';

export const MCP_ENTRYPOINT = resolve(import.meta.dirname, '../mcp/server.ts');
const MAX_POLICY_BYTES = 1024 * 1024;

function fileSize(path: string) {
	try {
		const stats = statSync(path);
		return stats.isFile() ? stats.size : undefined;
	} catch {
		return undefined;
	}
}

/** Inspect this checkout, independently of PATH, a client registration or the launch directory. */
export function installation(
	runtime = process.versions.node,
	entrypoint = MCP_ENTRYPOINT,
): Installation {
	return {
		runtime,
		compatible: runtime.startsWith('24.'),
		entrypoint: fileSize(entrypoint) !== undefined,
	};
}

type BindingCheck =
	{ state: 'verified'; target: ProbeBinding } | { state: Exclude<BindingState, 'verified'> };

/** Pin the canonical policy and root for a second independent check in the child. */
export function verifyBinding(binding?: ProbeBinding): BindingCheck {
	if (!binding) return { state: 'unspecified' };
	const size = fileSize(binding.policyPath);
	if (size === undefined) return { state: 'missing policy' };
	if (size > MAX_POLICY_BYTES) return { state: 'oversized policy' };
	try {
		const policyPath = realpathSync.native(binding.policyPath);
		const { docsRoot } = createProjectSession({ ...binding, policyPath, readOnly: true });
		return { state: 'verified', target: { policyPath, docsRoot } };
	} catch (error) {
		if (error instanceof Error) {
			if (error.message === 'Conflicting documentation roots.')
				return { state: 'conflicting root' };
			if ('path' in error && error.path === binding.policyPath) return { state: 'missing policy' };
			if (error.message === 'Expected a documentation directory.' || 'code' in error) {
				return { state: 'unavailable root' };
			}
		}
		return { state: 'invalid policy' };
	}
}
