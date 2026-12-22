import { RegistryError } from '../registry/errors.ts';
import { clientChecks } from './clients.ts';
import type { BindingState, Finding, ProbeIssue, Report } from './types.ts';

const BINDING_ADVICE: Record<Exclude<BindingState, 'verified' | 'unresolved project'>, string> = {
	unspecified:
		'Supply --config with an absolute policy path to verify the root and run a read-only probe.',
	'missing policy': 'Check that --config points to an accessible policy file.',
	'oversized policy': 'Use a policy no larger than 1 MiB for diagnostics.',
	'invalid policy':
		'Check the policy JSON, required fields and location outside the documentation root.',
	'conflicting root': 'Make --root match the directory resolved from the policy.',
	'unavailable root':
		'Check policy permissions, the policy-relative docsRoot directory and any --root assertion.',
};

const PROBE_ADVICE: Record<ProbeIssue, string> = {
	launch: 'Check the Node runtime, MCP entrypoint and binding. The server did not start cleanly.',
	timeout:
		'The probe exceeded its deadline and was stopped. Check local filesystem responsiveness.',
	interrupted: 'The probe was interrupted. Retry when ready.',
	oversize:
		'Probe output exceeded the byte limit. Check the size of the server catalog and metadata.',
	protocol: 'Check protocol compatibility, response IDs and unexpected stdout.',
	identity: 'Verify that initialization and describe_docs report the same Lore identity.',
	catalog: 'Check that the server advertises exactly the five read-only tools.',
	preview:
		'The server responded but ADR numbering is exhausted. Review the policy before issuing another decision.',
	description:
		'The server responded but describe_docs failed. Check metadata access and decision rules.',
	access:
		'Unexpected write access. Stop using this binding until read-only enforcement is restored.',
	exit: 'The server closed unexpectedly. Check the entrypoint and stdio transport.',
};

function probeChecks({ probe, agreement }: Report): Finding[] {
	const checks: Finding[] = [];
	if (probe.protocol)
		checks.push({ level: 'PASS', label: `MCP initialization: ${probe.protocol}` });
	if (probe.tools) checks.push({ level: 'PASS', label: `Read-only catalog: ${probe.tools} tools` });
	if (probe.issue)
		checks.push({
			level: 'FAIL',
			label: `MCP probe: ${probe.issue}`,
			advice: PROBE_ADVICE[probe.issue],
		});
	if (probe.state === 'available')
		checks.push({ level: 'PASS', label: 'Read-only mode and clean shutdown' });
	if (agreement === 'matching')
		checks.push({ level: 'PASS', label: 'Server and CLI versions match' });
	if (agreement === 'mismatched')
		checks.push({
			level: 'FAIL',
			label: 'Server and CLI versions differ',
			advice: 'Verify the checkout and package versions before relying on the server.',
		});
	return checks;
}

/** Classify evidence consistently for both commands without performing I/O or repairs. */
export function diagnose(report: Report): Finding[] {
	const { installation, binding, client } = report;
	const checks: Finding[] = [
		installation.compatible
			? { level: 'PASS', label: 'Node.js runtime' }
			: {
					level: 'FAIL',
					label: 'Incompatible runtime',
					advice: 'Use the pinned Node.js 24 release.',
				},
		installation.entrypoint
			? { level: 'PASS', label: 'Local MCP entrypoint' }
			: {
					level: 'FAIL',
					label: 'Missing MCP entrypoint',
					advice: 'Verify the MCP server files in this Lore installation.',
				},
	];
	if (binding === 'verified')
		checks.push({ level: 'PASS', label: 'Project policy and documentation root' });
	else if (binding === 'unresolved project') {
		const issue = report.registry?.state === 'failed' ? report.registry.problem : 'invalid';
		checks.push({
			level: 'FAIL',
			label: `Registry binding: ${issue}`,
			advice: new RegistryError(issue).message,
		});
	} else
		checks.push({
			level: binding === 'unspecified' ? 'WARN' : 'FAIL',
			label: `Project binding: ${binding}`,
			advice: BINDING_ADVICE[binding],
		});
	if (client) checks.push(...clientChecks(client));
	return [...checks, ...probeChecks(report)];
}
