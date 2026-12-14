import type { Readable } from 'node:stream';
import { inspectAntigravity } from '../clients/antigravity/registration.ts';
import { inspectClaudeCode } from '../clients/claude-code/registration.ts';
import { inspectCodex } from '../clients/codex/registration.ts';
import { inspectCursor } from '../clients/cursor/registration.ts';
import { inspectOpenCode } from '../clients/opencode/registration.ts';
import { inspectVSCode } from '../clients/vscode/registration.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { verifyBinding } from '../projects/verifyBinding.ts';
import { resolveRegisteredBinding } from '../registry/bindings.ts';
import { registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { SERVER_INFO } from '../version.ts';
import { installation } from './installation.ts';
import { probe } from './probe.ts';
import type { ClientEvidence, DiagnosticTarget, ProbeEvidence, Report } from './types.ts';

/** Compare independently observed server and checkout versions, including on partial probes. */
export function agreement(observed: string | undefined): Report['agreement'] {
	if (!observed) return 'unknown';
	return observed === SERVER_INFO.version ? 'matching' : 'mismatched';
}

function failedProject(id: string | undefined, error: unknown) {
	return {
		checked: { state: 'unresolved project' },
		registry: { ...(id && { id }), state: 'failed', problem: registryFailure(error).problem },
	} as const;
}

function verifyRegistered(
	selected: ReturnType<typeof resolveRegisteredBinding>,
	suppliedId?: string,
) {
	const { id, readOnly } = selected.project;
	try {
		return {
			checked: { state: 'verified', target: selected.verify() },
			registry: { id, state: 'verified', mode: readOnly ? 'read-only' : 'read-write' },
		} as const;
	} catch (error) {
		return failedProject(suppliedId, error);
	}
}

function selectTarget({ project, binding, workspace }: DiagnosticTarget) {
	if (project === undefined && workspace === undefined) {
		return {
			comparison: binding,
			verify: () => ({
				checked: binding ? verifyBinding(binding) : ({ state: 'unspecified' } as const),
				registry: undefined,
			}),
		};
	}
	try {
		if (workspace !== undefined) {
			const selected = resolveProject(registryDirectory(), workspace);
			return { comparison: { workspace }, verify: () => verifyRegistered(selected) };
		}
		const selected = resolveRegisteredBinding(registryDirectory(), project);
		return { comparison: selected.project, verify: () => verifyRegistered(selected, project) };
	} catch (error) {
		const failure = failedProject(project, error);
		return { comparison: undefined, verify: () => failure };
	}
}

/** An inspected client never supplies or overrides the CLI's probe binding. */
export async function collectStatus(
	target: DiagnosticTarget,
	stdin: Readable,
	signal: AbortSignal,
): Promise<Report> {
	const local = installation();
	signal.throwIfAborted();
	const { comparison, verify } = selectTarget(target);
	let client: ClientEvidence | undefined;
	if (target.client?.platform === 'codex')
		client = await inspectCodex(target.client, comparison, stdin, signal);
	else if (target.client?.platform === 'claude-code')
		client = await inspectClaudeCode(target.client, comparison, stdin, signal);
	else if (target.client?.platform === 'antigravity')
		client = inspectAntigravity(target.client, comparison);
	else if (target.client?.platform === 'cursor') client = inspectCursor(target.client, comparison);
	else if (target.client?.platform === 'vscode') client = inspectVSCode(target.client, comparison);
	else if (target.client) client = await inspectOpenCode(target.client, comparison, stdin, signal);
	signal.throwIfAborted();
	// Client input can take several seconds. Do not rely on a pre-input filesystem check.
	const { checked: binding, registry } = verify();
	let evidence: ProbeEvidence = { state: 'untested' };
	if (local.compatible && local.entrypoint && binding.state === 'verified') {
		evidence = await probe(binding.target, { signal });
	}
	return {
		installation: local,
		binding: binding.state,
		...(registry && { registry }),
		...(client && { client }),
		probe: evidence,
		agreement: agreement(evidence.version),
	};
}
