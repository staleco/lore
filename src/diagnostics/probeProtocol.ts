import { isRecord } from '../mcp/arguments.ts';
import { PROTOCOL_VERSIONS } from '../mcp/initialize.ts';
import { JSON_RPC } from '../mcp/types.ts';
import { SERVER_INFO } from '../version.ts';
import type { ProbeEvidence, ProbeIssue } from './types.ts';

const READ_TOOLS = ['describe_docs', 'list_docs', 'search_docs', 'read_doc', 'next_adr_number'];
const PROTOCOL = PROTOCOL_VERSIONS[0];
const VERSION = /^\d+\.\d+\.\d+$/;

function frame(message: object) {
	return `${JSON.stringify({ jsonrpc: JSON_RPC, ...message })}\n`;
}

export const INITIALIZE = frame({
	id: 1,
	method: 'initialize',
	params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: SERVER_INFO },
});

const NEXT = [
	frame({ method: 'notifications/initialized' }) + frame({ id: 2, method: 'ping' }),
	frame({ id: 3, method: 'tools/list' }),
	frame({ id: 4, method: 'tools/call', params: { name: 'describe_docs', arguments: {} } }),
] as const;

/** Never include the offending frame or its fields in an error. */
export class ProbeFailure extends Error {
	readonly issue: ProbeIssue;
	constructor(issue: ProbeIssue) {
		super(issue);
		this.issue = issue;
	}
}

function resultOf(line: string, id: number) {
	const message: unknown = JSON.parse(line);
	if (
		!isRecord(message) ||
		message.jsonrpc !== JSON_RPC ||
		message.id !== id ||
		'error' in message ||
		'method' in message ||
		!isRecord(message.result)
	) {
		throw new ProbeFailure('protocol');
	}
	return message.result;
}

function handshake(result: Record<string, unknown>) {
	const { serverInfo, capabilities, protocolVersion } = result;
	if (protocolVersion !== PROTOCOL || !isRecord(capabilities) || !isRecord(capabilities.tools)) {
		throw new ProbeFailure('protocol');
	}
	if (
		!isRecord(serverInfo) ||
		serverInfo.name !== SERVER_INFO.name ||
		typeof serverInfo.version !== 'string' ||
		serverInfo.version.length > 48 ||
		!VERSION.test(serverInfo.version)
	) {
		throw new ProbeFailure('identity');
	}
	return { version: serverInfo.version, protocol: PROTOCOL };
}

function checkCatalog(result: Record<string, unknown>) {
	if (!Array.isArray(result.tools) || 'nextCursor' in result) throw new ProbeFailure('catalog');
	const names = new Set<string>();
	for (const tool of result.tools as unknown[]) {
		if (
			!isRecord(tool) ||
			typeof tool.name !== 'string' ||
			!isRecord(tool.inputSchema) ||
			tool.inputSchema.type !== 'object'
		)
			throw new ProbeFailure('catalog');
		if (tool.name === 'edit_doc' || tool.name === 'write_doc') throw new ProbeFailure('access');
		names.add(tool.name);
	}
	if (result.tools.length !== READ_TOOLS.length || READ_TOOLS.some((name) => !names.has(name))) {
		throw new ProbeFailure('catalog');
	}
	return names.size;
}

function description(result: Record<string, unknown>, version: string | undefined) {
	const items: unknown = result.content;
	if (
		!Array.isArray(items) ||
		items.length !== 1 ||
		!isRecord(items[0]) ||
		items[0].type !== 'text' ||
		typeof items[0].text !== 'string'
	)
		throw new ProbeFailure('protocol');
	if (result.isError === true) {
		throw new ProbeFailure(
			items[0].text === 'Decision number space exhausted.' ? 'preview' : 'description',
		);
	}
	if ('isError' in result && result.isError !== false) throw new ProbeFailure('protocol');
	const value: unknown = JSON.parse(items[0].text);
	if (
		!isRecord(value) ||
		value.serverName !== SERVER_INFO.name ||
		value.serverVersion !== version
	) {
		throw new ProbeFailure('identity');
	}
	if (typeof value.readOnly !== 'boolean') throw new ProbeFailure('protocol');
	return value.readOnly;
}

/** Advance only after the expected response. Retain no instructions, categories or policy data. */
export class ProbeProtocol {
	private step = 0;
	private facts: ProbeEvidence = { state: 'untested' };

	receive(line: string) {
		const result = resultOf(line, this.step + 1);
		switch (this.step) {
			case 0:
				this.facts = { ...this.facts, ...handshake(result) };
				break;
			case 1:
				if (Object.keys(result).length) throw new ProbeFailure('protocol');
				break;
			case 2:
				this.facts = { ...this.facts, tools: checkCatalog(result) };
				break;
			case 3: {
				const readOnly = description(result, this.facts.version);
				this.facts = { ...this.facts, mode: readOnly ? 'read-only' : 'read-write' };
				if (!readOnly) throw new ProbeFailure('access');
				break;
			}
			default:
				throw new ProbeFailure('protocol');
		}
		return NEXT[this.step++];
	}

	finish(issue?: ProbeIssue): ProbeEvidence {
		if (!issue && this.step !== NEXT.length + 1) issue = this.step ? 'protocol' : 'launch';
		if (issue) return { ...this.facts, issue, state: issue === 'timeout' ? 'timed out' : 'failed' };
		return { ...this.facts, state: 'available' };
	}
}
