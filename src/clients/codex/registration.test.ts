import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { codexRegistration } from '../../../tests/helpers/syntheticClient.ts';
import { CLIENT_BYTES } from '../input.ts';
import { inspectCodex, registration } from './registration.ts';

const policy = { policyPath: '/atlas/policy.json', docsRoot: '/atlas/docs' };
const example = codexRegistration('--config', policy.policyPath, `--root=${policy.docsRoot}`);

it('compares policy and root literally and keeps disabled mode separate from access', () => {
	const disabled = { ...example, enabled: false, disabled_reason: 'private reason' };
	expect(registration(disabled, example.name, policy)).toEqual({
		registration: 'disabled',
		binding: 'same arguments',
		mode: 'read-only',
	});
	expect(registration(example, undefined, { policyPath: policy.policyPath }).binding).toBe(
		'different arguments',
	);
	expect(registration(example, 'other', policy)).toEqual({
		registration: 'missing',
		binding: 'unknown',
	});
});

it('recognizes an explicit Node launch without inferring workspace identity from cwd', () => {
	const workspace = '/synthetic/missing';
	const value = codexRegistration('--workspace', workspace, '--read-write');
	value.transport.command = process.execPath;
	expect(registration(value)).toEqual({
		registration: 'configured',
		binding: 'unknown',
		mode: 'read-write',
	});
	expect(registration(value, undefined, { workspace }).binding).toBe('same arguments');
	expect(registration(value, undefined, { workspace: value.transport.cwd }).binding).toBe(
		'different arguments',
	);
	expect(registration(value, undefined, policy).binding).toBe('different arguments');
});

it.each([
	{ type: 'streamable_http', url: 'https://example.invalid' },
	{ ...example.transport, command: 'sh' },
	{ ...example.transport, args: ['/other/src/mcp/server.ts', '--config', policy.policyPath] },
])('does not identify an unfamiliar launch by name', (transport) => {
	expect(registration({ ...example, name: 'lore', transport }, 'lore', policy)).toEqual({
		registration: 'unknown',
		binding: 'unknown',
	});
});

it.each([
	{ name: ' ' },
	{ enabled: 'false' },
	{ disabled_reason: 'disabled despite enabled flag' },
	{ transport: null },
	{ transport: { ...example.transport, args: [false] } },
	{ transport: { ...example.transport, url: 'https://example.invalid' } },
	{ transport: { ...example.transport, command: 'node\0' } },
	codexRegistration('--workspace', 'relative'),
	codexRegistration('--config', '/one', '--workspace', '/two'),
	codexRegistration('--config', '/one', '--read-write', '--read-only'),
	codexRegistration('--config', '/one', '--config', '/two'),
])('rejects malformed or contradictory launch data %#', (override) => {
	expect(registration({ ...example, ...override })).toEqual({
		registration: 'invalid',
		binding: 'unknown',
	});
});

it('accepts split input up to the byte limit and retains only registration facts', async () => {
	const bytes = Buffer.from(JSON.stringify(example));
	const input = Readable.from([bytes, Buffer.alloc(CLIENT_BYTES - bytes.length, 0x20)]);
	const result = await inspectCodex(
		{ platform: 'codex' },
		policy,
		input,
		new AbortController().signal,
	);
	expect(result).toEqual({
		platform: 'codex',
		scope: 'supplied JSON',
		registration: 'configured',
		mode: 'read-only',
		binding: 'same arguments',
		connection: 'unknown',
	});
});

it('rejects empty, malformed, ambiguous and oversized exports without echoing input', async () => {
	const text = JSON.stringify(example);
	const signal = new AbortController().signal;
	for (const input of [
		Buffer.alloc(0),
		Buffer.from(`[${text}]`),
		Buffer.from(`${text}${text}`),
		Buffer.from(`{"enabled":false,${text.slice(1)}`),
		Buffer.from(`/*private*/${text}`),
		Buffer.from([0xff]),
		Buffer.alloc(CLIENT_BYTES + 1, 0x20),
	]) {
		const result = await inspectCodex(
			{ platform: 'codex' },
			policy,
			Readable.from([input]),
			signal,
		);
		expect(result).toMatchObject({
			registration: 'invalid',
			connection: 'unknown',
			binding: 'unknown',
		});
		expect(JSON.stringify(result)).not.toMatch(/private|atlas|read-only/i);
	}
});
