import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { OpenCodeEvidence } from '../../diagnostics/types.ts';
import { CLIENT_BYTES, parseClientJson } from '../input.ts';

const READ_FLAGS = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;

function readFile(path: string) {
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
		return parseClientJson(bytes.subarray(0, size), true);
	} finally {
		closeSync(fd);
	}
}

function globalDirectory() {
	const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
	if (!isAbsolute(base)) throw new Error('Expected absolute configuration directory.');
	return join(base, 'opencode');
}

type Configuration = Pick<OpenCodeEvidence, 'globalFile'> &
	({ state: 'found'; value: unknown } | { state: 'missing' | 'invalid' | 'ambiguous' | 'unknown' });

function inspectFile(path: string): Configuration {
	try {
		return { state: 'found', value: readFile(path) };
	} catch (error) {
		if (error instanceof Error && 'code' in error) {
			return { state: error.code === 'ENOENT' ? 'missing' : 'unknown' };
		}
		return { state: 'invalid' };
	}
}

/** Inspect one file. Multiple global files require an explicit choice rather than a guessed merge. */
export function configuration(file?: string): Configuration {
	if (file !== undefined) return inspectFile(file);
	let found: Configuration = { state: 'missing' };
	try {
		const directory = globalDirectory();
		for (const globalFile of ['opencode.json', 'opencode.jsonc'] as const) {
			const result = inspectFile(join(directory, globalFile));
			if (result.state === 'missing') continue;
			if (found.state !== 'missing') return { state: 'ambiguous' };
			found = { ...result, globalFile };
		}
		return found;
	} catch {
		return { state: 'unknown' };
	}
}
