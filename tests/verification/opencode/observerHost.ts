import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { vi } from 'vitest';

/** Simulate fragmented observer output and independent helper closure without a subprocess. */
export function helper() {
	const child = Object.assign(new EventEmitter(), {
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => true),
		unref: vi.fn(),
		complete(output: string, code = 0) {
			child.stdout.write(output.slice(0, 1));
			child.stdout.write(output.slice(1));
			child.emit('close', code, null);
		},
	});
	return child;
}
