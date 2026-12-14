import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import type { RegistrationEvidence, RegistrationState } from '../diagnostics/types.ts';
import { parseBinding } from '../mcp/startup.ts';
import type { ProjectSelector } from '../projects/resolveProject.ts';

export function unrecognized(
	registration: Exclude<RegistrationState, 'configured' | 'disabled'>,
): RegistrationEvidence {
	return { registration, binding: 'unknown' };
}

export function nonblank(value: unknown): value is string {
	return typeof value === 'string' && !!value.trim() && !value.includes('\0');
}

export function launchArguments(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === 'string' && !item.includes('\0'))
	);
}

/** Compare literal launch selectors only. A configured workspace is never opened here. */
function sameArguments(a: ProjectSelector, b: ProjectSelector) {
	if ('workspace' in a) return 'workspace' in b && a.workspace === b.workspace;
	return 'policyPath' in b && a.policyPath === b.policyPath && a.docsRoot === b.docsRoot;
}

/** Inspect a direct Node launch without resolving the executable or interpreting its environment. */
export function inspectLaunch(
	node: string | undefined,
	argv: readonly string[],
	enabled: boolean,
	binding?: ProjectSelector,
): RegistrationEvidence {
	const [entrypoint, ...args] = argv;
	if ((node !== 'node' && node !== process.execPath) || entrypoint !== MCP_ENTRYPOINT)
		return unrecognized('unknown');
	try {
		const parsed = parseBinding(args);
		const same = binding && sameArguments(parsed, binding);
		return {
			registration: enabled ? 'configured' : 'disabled',
			mode: parsed.readOnly ? 'read-only' : 'read-write',
			binding: !binding ? 'unknown' : same ? 'same arguments' : 'different arguments',
		};
	} catch {
		return unrecognized('invalid');
	}
}
