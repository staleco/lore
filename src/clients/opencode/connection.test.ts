import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { snapshot } from '../../../tests/helpers/syntheticClient.ts';
import { CLIENT_BYTES, readSnapshot } from '../input.ts';
import { connection } from './connection.ts';

it('reports only the observed registration and never infers a connection from another entry', () => {
	expect(connection(snapshot('notes'), 'notes')).toBe('connected');
	expect(connection(snapshot('notes'), 'other')).toBe('unknown');
	expect(connection(snapshot('notes', { status: 'pending' }), 'notes')).toBe('unknown');
	for (const status of ['failed', 'needs_auth']) {
		expect(connection(snapshot('notes', { status, error: 'sensitive details' }), 'notes')).toBe(
			'disconnected',
		);
	}
});

it('rejects ambiguous names, missing locations and incomplete status objects', () => {
	const { data, location } = snapshot('notes');
	expect(() => connection({ data }, 'notes')).toThrow();
	expect(() => connection({ data: [...data, ...data], location }, 'notes')).toThrow();
	expect(() => connection(snapshot('notes', { status: 'failed' }), 'notes')).toThrow();
});

it('limits the byte stream before parsing, including split frames', async () => {
	const { signal } = new AbortController();
	const bytes = Buffer.from(JSON.stringify(snapshot('notes')));
	const read = (...chunks: Buffer[]) =>
		readSnapshot(Readable.from(chunks), signal, (value) => connection(value, 'notes'));
	expect(await read(bytes.subarray(0, 10), bytes.subarray(10))).toEqual({
		connection: 'connected',
		snapshot: 'supplied',
	});
	expect(await read(bytes, Buffer.alloc(CLIENT_BYTES))).toEqual({
		connection: 'unknown',
		snapshot: 'invalid',
	});
});
