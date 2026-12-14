import { isUtf8 } from 'node:buffer';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { ClientEvidence } from '../../diagnostics/types.ts';

export const CLIENT_BYTES = 1024 * 1024;
const MAX_DEPTH = 64;
const READ_FLAGS = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;

// Skip only complete comments and JSON whitespace outside quoted strings.
function skip(text: string, start: number, jsonc: boolean) {
	let i = start;
	while (i < text.length) {
		if (/[ \t\n\r]/.test(text.charAt(i))) i++;
		else if (jsonc && text.startsWith('//', i)) {
			while (i < text.length && !/[\n\r]/.test(text.charAt(i))) i++;
		} else if (jsonc && text.startsWith('/*', i)) {
			const end = text.indexOf('*/', i + 2);
			if (end < 0) throw new Error('Incomplete comment.');
			i = end + 2;
		} else break;
	}
	return i;
}

function stringEnd(text: string, start: number) {
	for (let i = start + 1; i < text.length; i++) {
		if (text[i] === '"') return i + 1;
		if (text[i] === '\\') i++;
	}
	throw new Error('Incomplete string.');
}

function rememberKey(keys: Set<string> | undefined, token: string) {
	const key: unknown = JSON.parse(token);
	if (!keys || typeof key !== 'string' || keys.has(key)) throw new Error('Ambiguous key.');
	keys.add(key);
}

/** Leave JSON grammar to Node, rejecting duplicate keys before JSON.parse can hide an override. */
export function parseClientJson(bytes: Buffer, jsonc = false): unknown {
	if (bytes.length > CLIENT_BYTES || !isUtf8(bytes)) throw new Error('Invalid client data.');
	const text = bytes.toString();
	const stack: (Set<string> | null)[] = [];
	let clean = '';
	let previous = '';
	for (let i = skip(text, 0, jsonc); i < text.length;) {
		const start = i;
		const char = text.charAt(start);
		const end = char === '"' ? stringEnd(text, start) : start + 1;
		i = skip(text, end, jsonc);
		if (char === '{' || char === '[') stack.push(char === '{' ? new Set() : null);
		if (stack.length > MAX_DEPTH) throw new Error('Client input nested too deeply.');
		if (char === '}' || char === ']') stack.pop();
		if (char === '"' && text[i] === ':') {
			rememberKey(stack.at(-1) ?? undefined, text.slice(start, end));
		}
		if (jsonc && char === ',' && (text[i] === '}' || text[i] === ']')) {
			if (!previous || '[{,'.includes(previous)) throw new Error('Unexpected comma.');
			continue;
		}
		clean += text.slice(start, end);
		previous = char;
		if (i > end) clean += ' ';
	}
	return JSON.parse(clean);
}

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

type Configuration = Pick<ClientEvidence, 'globalFile'> &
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
