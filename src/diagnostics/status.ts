import type { Readable } from 'node:stream';
import { inspectOpenCode } from '../clients/opencode/registration.ts';
import { SERVER_INFO } from '../version.ts';
import { installation, verifyBinding } from './installation.ts';
import { probe } from './probe.ts';
import type { DiagnosticTarget, ProbeEvidence, Report } from './types.ts';

/** Compare independently observed server and checkout versions, including on partial probes. */
export function agreement(observed: string | undefined): Report['agreement'] {
	if (!observed) return 'unknown';
	return observed === SERVER_INFO.version ? 'matching' : 'mismatched';
}

/** An inspected client never supplies or overrides the CLI's probe binding. */
export async function collectStatus(
	target: DiagnosticTarget,
	stdin: Readable,
	signal: AbortSignal,
): Promise<Report> {
	const local = installation();
	const client = target.client
		? await inspectOpenCode(target.client, target.binding, stdin, signal)
		: undefined;
	signal.throwIfAborted();
	const binding = verifyBinding(target.binding);
	let evidence: ProbeEvidence = { state: 'untested' };
	if (local.compatible && local.entrypoint && binding.state === 'verified') {
		evidence = await probe(binding.target, { signal });
	}
	return {
		installation: local,
		binding: binding.state,
		...(client && { client }),
		probe: evidence,
		agreement: agreement(evidence.version),
	};
}
