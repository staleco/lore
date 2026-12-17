import { isUtf8 } from 'node:buffer';

const MAX_DEPTH = 64;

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
export function parseConfiguration(bytes: Buffer, limit: number, jsonc = false): unknown {
	if (bytes.length > limit || !isUtf8(bytes)) throw new Error('Invalid configuration data.');
	const text = bytes.toString();
	const stack: (Set<string> | null)[] = [];
	let clean = '';
	let previous = '';
	for (let i = skip(text, 0, jsonc); i < text.length; ) {
		const start = i;
		const char = text.charAt(start);
		const end = char === '"' ? stringEnd(text, start) : start + 1;
		i = skip(text, end, jsonc);
		if (char === '{' || char === '[') stack.push(char === '{' ? new Set() : null);
		if (stack.length > MAX_DEPTH) throw new Error('Configuration nested too deeply.');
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
