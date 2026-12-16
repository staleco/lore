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

/** Compare literal selectors only. Inspection cannot verify a binding assertion without I/O. */
function compareArguments(a: ReturnType<typeof parseBinding>, b?: ProjectSelector) {
	if (!b || a.expected !== undefined) return 'unknown';
	const same =
		'workspace' in a
			? 'workspace' in b && a.workspace === b.workspace
			: 'policyPath' in b && a.policyPath === b.policyPath && a.docsRoot === b.docsRoot;
	return same ? 'same arguments' : 'different arguments';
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
		return {
			registration: enabled ? 'configured' : 'disabled',
			mode: parsed.readOnly ? 'read-only' : 'read-write',
			binding: compareArguments(parsed, binding),
		};
	} catch {
		return unrecognized('invalid');
	}
}
