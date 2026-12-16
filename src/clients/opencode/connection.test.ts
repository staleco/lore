import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { snapshot } from '../../../tests/helpers/syntheticClient.ts';
import { CLIENT_BYTES, readSnapshot } from '../input.ts';
import { connection } from './connection.ts';

it('does not infer a current activation from stale, partial or overlapping names', () => {
	const name = `lore_${'a'.repeat(32)}`;
	const other = `lore_${'b'.repeat(32)}`;
	const current = snapshot(name);
	expect(connection(current, undefined)).toBe('unknown');
	expect(connection(current, other)).toBe('unknown');
	expect(connection(snapshot(`${name}_extra`), name)).toBe('unknown');
	for (const conflict of [other, 'lore', name.replace('_', '.')]) {
		const data = [...current.data, ...snapshot(conflict).data];
		expect(connection({ ...current, data }, name)).toBe('unknown');
	}
});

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
