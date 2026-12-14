import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { claudeInit } from '../../../tests/helpers/syntheticClient.ts';
import { CLIENT_BYTES, readSnapshot } from '../input.ts';
import { connection } from './connection.ts';

it('matches only the selected name and keeps pending or unfamiliar status unknown', () => {
	expect(connection(claudeInit('notes'), 'notes')).toBe('connected');
	expect(connection(claudeInit('other'), 'notes')).toBe('unknown');
	expect(connection(claudeInit('notes'), undefined)).toBe('unknown');
	for (const status of ['pending', 'retrying'])
		expect(connection(claudeInit('notes', status), 'notes')).toBe('unknown');
	for (const status of ['disabled', 'failed', 'needs-auth'])
		expect(connection(claudeInit('notes', status), 'notes')).toBe('disconnected');
});

it('validates all entries even after finding a connected match', () => {
	const event = claudeInit('notes');
	for (const entry of [
		{ name: 'notes', status: 'failed' },
		{ name: '', status: 'connected' },
		{ name: 'other', status: false },
		{ name: 'other', status: 'pending', source: [] },
	]) {
		expect(() =>
			connection({ ...event, mcp_servers: [...event.mcp_servers, entry] }, 'notes'),
		).toThrow();
	}
});

it('rejects the wrong envelope, multiple events and oversized snapshot input', async () => {
	const event = claudeInit('notes');
	const text = JSON.stringify(event);
	for (const input of [
		JSON.stringify({ ...event, type: 'assistant' }),
		JSON.stringify({ ...event, subtype: 'status' }),
		JSON.stringify({ type: 'system', subtype: 'init' }),
		`${text}\n${text}`,
		text.padEnd(CLIENT_BYTES + 1),
	]) {
		const result = await readSnapshot(
			Readable.from([Buffer.from(input)]),
			new AbortController().signal,
			(value) => connection(value, 'notes'),
		);
		expect(result).toEqual({ connection: 'unknown', snapshot: 'invalid' });
	}
});
