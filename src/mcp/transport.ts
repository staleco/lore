import { isUtf8 } from 'node:buffer';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { failure } from './errors.ts';
import { handleMessage } from './protocol.ts';
import type { McpContext, Response } from './types.ts';

const NEWLINE = 0x0a;
const INITIAL_CAPACITY = 4096;
export const MAX_FRAME_BYTES = 8 * 1024 * 1024;

// Count bytes before decoding. Keep discarding an oversized request through its delimiter so
// a trailing fragment can never become a second, apparently valid command.
class FrameBuffer {
	private bytes = Buffer.alloc(INITIAL_CAPACITY);
	private length = 0;
	private oversized = false;
	private readonly limit: number;

	constructor(limit: number) {
		this.limit = limit;
	}

	append(part: Buffer) {
		if (this.oversized) return;
		const next = this.length + part.length;
		if (next > this.limit) {
			this.oversized = true;
			return;
		}
		if (next > this.bytes.length) {
			const capacity = Math.min(this.limit, Math.max(next, this.bytes.length * 2));
			const buffer = Buffer.allocUnsafe(capacity);
			this.bytes.copy(buffer, 0, 0, this.length);
			this.bytes = buffer;
		}
		part.copy(this.bytes, this.length);
		this.length = next;
	}

	finish(context: McpContext): Response | null {
		const frame = this.bytes.subarray(0, this.length);
		this.length = 0;
		if (this.oversized) {
			this.oversized = false;
			return failure('oversize');
		}
		if (!isUtf8(frame)) return failure('parse');
		const line = frame.toString('utf8').trim();
		if (!line) return null;
		let message: unknown;
		try {
			message = JSON.parse(line);
		} catch {
			return failure('parse');
		}
		return handleMessage(context, message);
	}
}

function* processChunk(chunk: Buffer, frame: FrameBuffer, context: McpContext) {
	let start = 0;
	let end = chunk.indexOf(NEWLINE);
	while (end !== -1) {
		frame.append(chunk.subarray(start, end));
		const response = frame.finish(context);
		if (response) yield `${JSON.stringify(response)}\n`;
		start = end + 1;
		end = chunk.indexOf(NEWLINE, start);
	}
	frame.append(chunk.subarray(start));
}

/** Process frames sequentially with stream backpressure, flushing a final frame on clean EOF. */
export async function serveStdio(
	context: McpContext,
	input: Readable,
	output: Writable,
	maxFrameBytes = MAX_FRAME_BYTES,
) {
	const frame = new FrameBuffer(maxFrameBytes);
	async function* responses(chunks: AsyncIterable<unknown>) {
		for await (const chunk of chunks) {
			if (!Buffer.isBuffer(chunk)) throw new Error('Expected a binary input stream.');
			yield* processChunk(chunk, frame, context);
		}
		const last = frame.finish(context);
		if (last) yield `${JSON.stringify(last)}\n`;
	}
	await pipeline(input, responses, output);
}
