import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { CLIENT_BYTES, parseClientJson } from './input.ts';

const READ_FLAGS = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;

function readFile(path: string, jsonc: boolean) {
	const fd = openSync(path, READ_FLAGS);
	try {
		const info = fstatSync(fd);
		if (!info.isFile() || info.size > CLIENT_BYTES) throw new Error('Invalid client file.');
		const bytes = Buffer.alloc(info.size + 1);
		let size = 0;
		while (size < bytes.length) {
			const count = readSync(fd, bytes, size, bytes.length - size, size);
			if (!count) break;
			size += count;
		}
		if (size !== info.size) throw new Error('Client file changed.');
		return parseClientJson(bytes.subarray(0, size), jsonc);
	} finally {
		closeSync(fd);
	}
}

/** Read only the named file. The adapter owns discovery, syntax choice and interpretation. */
export function inspectFile(path: string, format: 'json' | 'jsonc') {
	try {
		return { state: 'found', value: readFile(path, format === 'jsonc') } as const;
	} catch (error) {
		if (error instanceof Error && 'code' in error)
			return { state: error.code === 'ENOENT' ? 'missing' : 'unknown' } as const;
		return { state: 'invalid' } as const;
	}
}
