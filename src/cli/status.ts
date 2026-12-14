import { CLIENT_NAMES } from '../diagnostics/clients.ts';
import type { ClientEvidence, OpenCodeEvidence, Report } from '../diagnostics/types.ts';
import { SERVER_INFO } from '../version.ts';

function openCodeStatus(client: OpenCodeEvidence) {
	return [
		...(client.scope === 'global'
			? [`Global configuration: ${client.globalFile ?? 'opencode.json / opencode.jsonc'}`]
			: []),
		...(client.adapter
			? [
					`OpenCode adapter (disk): ${client.adapter.state}`,
					`Adapter restoration: ${client.adapter.restore}`,
				]
			: []),
		...(client.dynamic ? ['Location registration (plugin): unknown'] : []),
	];
}

function clientStatus(client: ClientEvidence) {
	const registration = [
		...(client.platform === 'vscode' ? [`VS Code configuration format: ${client.format}`] : []),
		`${CLIENT_NAMES[client.platform]} registration (${client.scope} only): ${client.registration}`,
		`Configured mode (arguments): ${client.mode ?? 'unknown'}`,
		`Registration vs probe: ${client.binding}`,
	];
	if (!('snapshot' in client))
		return [
			...registration,
			'Client workspace: unknown',
			...(client.scope === 'explicit file' ? ['Client tools: unknown'] : []),
			`Client connection: ${client.connection}`,
		];
	const claude = client.platform === 'claude-code';
	return [
		...(claude ? [] : openCodeStatus(client)),
		...registration,
		...(claude ? ['Client workspace: unknown'] : []),
		`Client snapshot: ${client.snapshot}`,
		`Client connection (${claude ? 'system/init' : 'snapshot'} by name only): ${client.connection}`,
		'Other configuration layers may override this registration.',
	];
}

/** Label observations by source. A probe is a new session, never an existing client connection. */
export function statusLines(report: Report): string[] {
	const { installation, binding, probe, client, registry } = report;
	const local = !installation.compatible
		? 'incompatible'
		: installation.entrypoint
			? 'available'
			: 'missing entrypoint';
	const lines = [
		`Lore CLI: ${SERVER_INFO.version}`,
		`Node.js: ${installation.runtime}`,
		`Local installation: ${local}`,
	];
	if (registry) {
		if (registry.id) lines.push(`Project: ${registry.id}`);
		lines.push(`Registry binding: ${registry.state}`);
		if (registry.state === 'verified') lines.push(`Registered mode: ${registry.mode}`);
	}
	lines.push(`Project binding: ${binding}`);
	if (client) lines.push(...clientStatus(client));
	else lines.push('Registration: not inspected', 'Client connection: unknown');
	lines.push(`MCP probe: ${probe.state}`);
	if (probe.version)
		lines.push(
			`Probe server: ${SERVER_INFO.name} ${probe.version}`,
			`Version agreement: ${report.agreement}`,
		);
	if (probe.protocol) lines.push(`Probe protocol: ${probe.protocol}`);
	if (probe.tools) lines.push(`Probe tools: ${probe.tools}`);
	lines.push(`Probe mode: ${probe.mode ?? 'unknown'}`);
	return lines;
}
