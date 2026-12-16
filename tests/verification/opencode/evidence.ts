import assert from 'node:assert/strict';
import { join } from 'node:path';
import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { INITIALIZE, ProbeProtocol } from '../../../src/diagnostics/probeProtocol.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { JSON_RPC } from '../../../src/mcp/types.ts';
import type { Fixtures, Target } from './fixtures.ts';
import type { Channel, Supervisor } from './supervisor.ts';

const HOST = join(import.meta.dirname, '../../helpers/adapterHost.ts');
const PATH = 'common.md';

function expectedLaunch(target: Target, config: string) {
	return {
		type: 'local',
		command: [process.execPath, MCP_ENTRYPOINT, '--workspace', target.workspace, '--read-only'],
		environment: { XDG_CONFIG_HOME: config },
		protocol: 'legacy',
		pool: false,
	};
}

/** One substitute host holds both transforms. Never execute a command from the response. */
export async function checkHost(data: Fixtures, plugin: string, supervisor: Supervisor) {
	const targets = [data.atlas, data.meridian];
	const locations = targets.map((target) => target.workspace);
	const host = supervisor.start([HOST, plugin, ...locations, ...data.denied]);
	const result: unknown = JSON.parse(await host.request());
	await host.finish();
	assert.deepEqual(result, [
		...targets.map((target) => expectedLaunch(target, data.env.XDG_CONFIG_HOME)),
		...data.denied.map(() => null),
	]);
}

function response(line: string, id: number) {
	const frame: unknown = JSON.parse(line);
	assert(isRecord(frame) && frame.jsonrpc === JSON_RPC && frame.id === id);
	assert(!('error' in frame) && !('method' in frame) && isRecord(frame.result));
	return frame.result;
}

function payload(result: Record<string, unknown>) {
	assert(!result.isError && Array.isArray(result.content) && result.content.length === 1);
	const item: unknown = result.content[0];
	assert(isRecord(item) && item.type === 'text' && typeof item.text === 'string');
	const value: unknown = JSON.parse(item.text);
	assert(isRecord(value));
	return value;
}

/** A complete read-only catalog can still expose another project's category choices. */
function checkCategories(line: string, target: Target) {
	const { tools } = response(line, 3);
	assert(Array.isArray(tools));
	for (const tool of tools) {
		assert(isRecord(tool));
		if (tool.name !== 'list_docs' && tool.name !== 'search_docs') continue;
		assert(isRecord(tool.inputSchema));
		const { properties } = tool.inputSchema;
		assert(isRecord(properties) && isRecord(properties.category));
		assert.deepEqual(properties.category.enum, [target.category, 'root']);
	}
}

async function initialize(channel: Channel, target: Target) {
	const probe = new ProbeProtocol();
	let line = await channel.request(INITIALIZE);
	const { instructions } = response(line, 1);
	assert(typeof instructions === 'string' && instructions.includes(`${target.category} (1)`));
	let id = 1;
	for (let input = probe.receive(line); input; input = probe.receive(line)) {
		line = await channel.request(input);
		if (++id === 3) checkCategories(line, target);
	}
	assert.equal(probe.finish().state, 'available');
	const { adr, totalDocs } = payload(response(line, 4));
	assert.equal(totalDocs, 2);
	assert(isRecord(adr) && adr.directory === target.category);
}

async function call(channel: Channel, id: number, name: string, args: object) {
	const params = { name, arguments: args };
	const request = { jsonrpc: JSON_RPC, id, method: 'tools/call', params };
	return response(await channel.request(`${JSON.stringify(request)}\n`), id);
}

async function checkMutations(channel: Channel, { sentinel }: Target) {
	const write = { path: PATH, content: 'changed', overwrite: true };
	const edit = { path: PATH, target: sentinel, replacement: 'changed' };
	const denied = {
		isError: true,
		content: [{ type: 'text', text: 'Tool disabled in read-only mode.' }],
	};
	assert.deepEqual(await call(channel, 6, 'write_doc', write), denied);
	assert.deepEqual(await call(channel, 7, 'edit_doc', edit), denied);
}

export type SessionStage = 'initialize' | 'read' | 'mutations' | 'finish';

/** Require both sessions to finish initialization before reading either sentinel. */
export async function checkPair(
	data: Fixtures,
	start: (target: Target) => Channel,
	enter?: (stage: SessionStage) => void,
) {
	const sessions = [data.atlas, data.meridian].map((target) => ({
		target,
		channel: start(target),
	}));
	enter?.('initialize');
	await Promise.all(sessions.map(({ channel, target }) => initialize(channel, target)));
	enter?.('read');
	for (const { channel, target } of sessions) {
		const value = payload(await call(channel, 5, 'read_doc', { path: PATH }));
		assert.equal(value.content, target.sentinel);
	}
	enter?.('mutations');
	for (const { channel, target } of sessions) await checkMutations(channel, target);
	enter?.('finish');
	await Promise.all(sessions.map(({ channel }) => channel.finish()));
}

export function checkSessions(data: Fixtures, supervisor: Supervisor) {
	return checkPair(data, (target) =>
		supervisor.start([MCP_ENTRYPOINT, '--workspace', target.workspace, '--read-only']),
	);
}
