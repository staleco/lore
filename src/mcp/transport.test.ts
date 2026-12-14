import { Readable, Writable } from 'node:stream';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { bindServer } from './startup.ts';
import { serveStdio } from './transport.ts';

const PING = JSON.stringify({ jsonrpc: '2.0', method: 'ping', id: 'π' });

async function exchange(chunks: Buffer[], limit?: number) {
	const { policyPath } = syntheticProject();
	const context = bindServer(['--config', policyPath]);
	let text = '';
	const output = new Writable({
		highWaterMark: 1,
		write(chunk: Buffer, _encoding, done) {
			text += chunk.toString();
			setImmediate(done);
		},
	});
	await serveStdio(context, Readable.from(chunks), output, limit);
	expect(text.endsWith('\n')).toBe(true);
	return text
		.trimEnd()
		.split('\n')
		.map((line): unknown => JSON.parse(line));
}

it('preserves split UTF-8 frames, ignores blank lines and flushes the last request on EOF', async () => {
	const bytes = Buffer.from(`${PING}\r\n\n${PING}`);
	const split = bytes.indexOf('π') + 1;
	const responses = await exchange([bytes.subarray(0, split), bytes.subarray(split)]);
	const pong = { jsonrpc: '2.0', id: 'π', result: {} };
	expect(responses).toEqual([pong, pong]);
});

it('discards the whole oversized line and recovers at the next delimiter', async () => {
	const limit = Buffer.byteLength(PING);
	const responses = await exchange(
		[Buffer.alloc(limit + 1, 0x20), Buffer.from(`${PING}\n${PING}\n`)],
		limit,
	);
	expect(responses).toMatchObject([
		{ id: null, error: { code: -32600 } },
		{ id: 'π', result: {} },
	]);
});

it('preserves accumulated bytes when a split frame grows beyond the initial buffer', async () => {
	const longId = 'a'.repeat(5000);
	const frame = Buffer.from(PING.replace('π', longId));
	const responses = await exchange([frame.subarray(0, 3000), frame.subarray(3000)]);
	expect(responses).toEqual([{ jsonrpc: '2.0', id: longId, result: {} }]);
});

it('recovers from malformed JSON and invalid UTF-8 without echoing input', async () => {
	const responses = await exchange([
		Buffer.from('secret-invalid\n'),
		Buffer.from([0xff, 0x0a]),
		Buffer.from(PING),
	]);
	expect(responses).toMatchObject([
		{ error: { code: -32700 } },
		{ error: { code: -32700 } },
		{ result: {} },
	]);
	expect(JSON.stringify(responses)).not.toContain('secret-invalid');
});
