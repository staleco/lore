import { RegistryError } from '../registry/errors.ts';
import type {
	BindingState,
	ClientEvidence,
	OpenCodeEvidence,
	ProbeIssue,
	Report,
} from './types.ts';

export interface Finding {
	readonly level: 'PASS' | 'WARN' | 'FAIL';
	readonly label: string;
	readonly advice?: string;
}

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

const DISABLED_ADVICE = 'Check whether this registration should remain disabled.';

const OPENCODE_ADVICE = {
	missing: 'Check the inspected file and registration name. Other configuration layers may differ.',
	disabled: DISABLED_ADVICE,
	ambiguous: 'Select one file with --client-config and one registration with --server.',
	invalid: 'Check OpenCode V2 mcp.servers, JSONC syntax and local server arguments.',
	unknown:
		'Check file permissions and use a direct Node command with this checkout’s absolute MCP entrypoint.',
};

const CODEX_ADVICE = {
	missing: 'Check that --server matches the name in the supplied Codex registration.',
	disabled: DISABLED_ADVICE,
	ambiguous: 'Supply only one Codex registration.',
	invalid: 'Supply one complete codex mcp get NAME --json object and check its launch arguments.',
	unknown: 'Check for a direct stdio Node command with this checkout’s absolute MCP entrypoint.',
};

function registrationChecks(client: ClientEvidence): Finding[] {
	const { registration, scope } = client;
	const codex = client.platform === 'codex';
	const advice = codex ? CODEX_ADVICE : OPENCODE_ADVICE;
	const checks: Finding[] = [];
	const label = `${codex ? 'Codex' : 'OpenCode'} registration (${scope}): ${registration}`;
	if (!codex && client.adapter?.state === 'conflict')
		checks.push({
			level: 'FAIL',
			label: 'Adapter restoration blocked',
			advice: 'Inspect the managed plugin and receipt before making changes.',
		});
	if (!codex && client.dynamic) checks.push({ level: 'PASS', label: 'OpenCode adapter on disk' });
	else if (registration === 'configured') checks.push({ level: 'PASS', label });
	else
		checks.push({
			level: registration === 'disabled' ? 'WARN' : 'FAIL',
			label,
			advice: advice[registration],
		});
	if (client.binding === 'different arguments')
		checks.push({
			level: 'WARN',
			label: 'Registration and probe use different arguments',
			advice:
				'Compare the workspace or policy and root paths. The probe covers only the explicit CLI target.',
		});
	return checks;
}

function snapshotCheck({ connection, snapshot }: OpenCodeEvidence): Finding {
	const statusLabel = `Client snapshot (registration name only): ${connection}`;
	if (snapshot === 'invalid')
		return {
			level: 'FAIL',
			label: statusLabel,
			advice: 'Supply a complete, bounded OpenCode GET /api/mcp JSON response through stdin.',
		};
	if (connection === 'connected') return { level: 'PASS', label: statusLabel };
	return {
		level: 'WARN',
		label: statusLabel,
		advice:
			'Check /mcps in the intended OpenCode location or supply a current snapshot with --client-status-stdin.',
	};
}

function connectionCheck(client: ClientEvidence): Finding {
	if (client.platform === 'opencode') return snapshotCheck(client);
	return {
		level: 'WARN',
		label: 'Codex connection: unknown',
		advice:
			'Check /mcp in the intended Codex session. A registration only describes configuration.',
	};
}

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
					advice: 'Verify src/mcp/server.ts in this checkout.',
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
	if (client) checks.push(...registrationChecks(client), connectionCheck(client));
	return [...checks, ...probeChecks(report)];
}
