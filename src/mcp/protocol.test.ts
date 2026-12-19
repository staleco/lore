import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { SERVER_INFO } from '../version.ts';
import { handleMessage } from './protocol.ts';
import { bindServer } from './startup.ts';

function server() {
	const project = syntheticProject();
	project.seed('notes/index.md', 'sensitive body');
	return bindServer(['--config', project.policyPath]);
}

it.each([
	['2025-06-18', '2025-06-18'],
	['2025-03-26', '2025-03-26'],
	['2024-11-05', '2024-11-05'],
	['unrecognized', '2025-06-18'],
])('negotiates %s and advertises live categories without document bodies', (requested, version) => {
	const result = handleMessage(server(), {
		jsonrpc: '2.0',
		id: 'init',
		method: 'initialize',
		params: { protocolVersion: requested },
	});
	expect(result).toMatchObject({
		id: 'init',
		result: {
			serverInfo: SERVER_INFO,
			protocolVersion: version,
			capabilities: { tools: {}, prompts: {} },
		},
	});
	expect(JSON.stringify(result)).toContain('notes (1)');
	expect(JSON.stringify(result)).not.toContain('sensitive body');
});

it('handles notifications silently and echoes zero on ping', () => {
	const context = server();
	expect(
		handleMessage(context, { jsonrpc: '2.0', method: 'notifications/initialized' }),
	).toBeNull();
	expect(handleMessage(context, { jsonrpc: '2.0', method: 'notifications/cancelled' })).toBeNull();
	expect(handleMessage(context, { jsonrpc: '2.0', id: 0, method: 'ping' })).toEqual({
		jsonrpc: '2.0',
		id: 0,
		result: {},
	});
});

it('ignores calls without an ID even when the binding allows writes', () => {
	const project = syntheticProject();
	const context = bindServer(['--config', project.policyPath, '--read-write']);
	const notice = {
		jsonrpc: '2.0',
		method: 'tools/call',
		params: { name: 'write_doc', arguments: { path: 'unexpected.md', content: 'x' } },
	};
	expect(handleMessage(context, notice)).toBeNull();
	expect(context.engine.describe().totalDocs).toBe(0);
});

it('keeps discovery failures private and preserves the request ID', () => {
	const context = {
		...server(),
		categories: () => {
			throw new Error('private directory');
		},
	};
	const result = handleMessage(context, { jsonrpc: '2.0', id: 'catalog', method: 'tools/list' });
	expect(result).toMatchObject({ id: 'catalog', error: { code: -32603 } });
	expect(JSON.stringify(result)).not.toContain('private directory');
});

it('separates envelope, method and parameter errors without reflecting arbitrary input', () => {
	const context = server();
	const request = { jsonrpc: '2.0', id: 'a', method: 'tools/call' };
	expect(handleMessage(context, { ...request, id: [] })).toMatchObject({
		id: null,
		error: { code: -32600 },
	});
	expect(handleMessage(context, request)).toMatchObject({ id: 'a', error: { code: -32602 } });
	const unknown = handleMessage(context, { ...request, method: 'private-input' });
	expect(unknown).toMatchObject({ id: 'a', error: { code: -32601 } });
	expect(JSON.stringify(unknown)).not.toContain('private-input');
});
