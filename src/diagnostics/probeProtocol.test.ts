import { expect, it } from 'vitest';
import { ProbeProtocol } from './probeProtocol.ts';

const IDENTITY = { name: 'lore', version: '0.4.2' };
const NAMES = ['list_docs', 'describe_docs', 'read_doc', 'next_adr_number', 'search_docs'];

function response(id: number, result: object) {
	return JSON.stringify({ jsonrpc: '2.0', id, result });
}

function initialized() {
	const protocol = new ProbeProtocol();
	protocol.receive(
		response(1, {
			protocolVersion: '2025-06-18',
			serverInfo: IDENTITY,
			capabilities: { tools: {} },
			instructions: 'private',
		}),
	);
	protocol.receive(response(2, {}));
	return protocol;
}

function catalog(names: string[]) {
	return response(3, { tools: names.map((name) => ({ name, inputSchema: { type: 'object' } })) });
}

function description(readOnly: boolean, version = IDENTITY.version) {
	const text = JSON.stringify({
		serverName: 'lore',
		serverVersion: version,
		readOnly,
		categories: ['private'],
	});
	return response(4, { content: [{ type: 'text', text }] });
}

it('requires exact IDs, an initial handshake and consistent server identity', () => {
	expect(() => new ProbeProtocol().receive(response(2, {}))).toThrow('protocol');
	const protocol = initialized();
	protocol.receive(catalog(NAMES));
	expect(() => protocol.receive(description(true, '0.0.1'))).toThrow('identity');
});

it('rejects missing or duplicate tools and unexpected write access', () => {
	expect(() => initialized().receive(catalog(NAMES.slice(1)))).toThrow('catalog');
	expect(() => initialized().receive(catalog([...NAMES.slice(1), 'read_doc']))).toThrow('catalog');
	expect(() => initialized().receive(catalog([...NAMES, 'edit_doc']))).toThrow('access');
	const protocol = initialized();
	protocol.receive(catalog(NAMES));
	expect(() => protocol.receive(description(false))).toThrow('access');
	expect(protocol.finish('access').mode).toBe('read-write');
});

it('keeps only selected evidence, rejects trailing frames and never requests a document', () => {
	const protocol = initialized();
	const next = protocol.receive(catalog(NAMES));
	expect(next).toContain('describe_docs');
	expect(protocol.receive(description(true))).toBeUndefined();
	expect(protocol.finish()).toEqual({
		state: 'available',
		version: '0.4.2',
		protocol: '2025-06-18',
		tools: 5,
		mode: 'read-only',
	});
	expect(() => protocol.receive(response(5, {}))).toThrow('protocol');
});
