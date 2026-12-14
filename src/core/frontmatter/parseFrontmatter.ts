import type { Frontmatter } from './types.ts';

const DELIMITER = '---';
const SCALARS = new Set<string>([
	'number',
	'title',
	'description',
	'author',
	'date',
	'status',
	'classification',
]);

function unquote(value: string): string {
	const text = value.trim();
	const quote = text[0];
	if (text.length > 1 && (quote === '"' || quote === "'") && text.endsWith(quote)) {
		return text.slice(1, -1);
	}
	return text;
}

function header(markdown: string): string[] {
	const firstBreak = markdown.indexOf('\n');
	if (firstBreak < 0 || markdown.slice(0, firstBreak).trim() !== DELIMITER) return [];
	const end = /^---\r?$/gm;
	end.lastIndex = firstBreak + 1;
	const closing = end.exec(markdown);
	return closing ? markdown.slice(firstBreak + 1, closing.index).split(/\r?\n/) : [];
}

/** Parse the supported Markdown metadata subset without evaluating arbitrary YAML. */
export function parseFrontmatter(markdown: string): Frontmatter {
	const scalars: Record<string, string> = {};
	const permissions: string[] = [];
	const navigation = new Map<string, string>();
	let block: string | undefined;
	for (const line of header(markdown)) {
		if (!line.trim() || line.trimStart().startsWith('#')) continue;
		const item = block === 'permissions' && /^\s+-\s+(.+)$/.exec(line);
		if (item) {
			permissions.push(unquote(item[1] ?? ''));
			continue;
		}
		const nested = block === 'navigation' && /^\s+([\w-]+):\s*(.*)$/.exec(line);
		if (nested && nested[1]) {
			navigation.set(nested[1], unquote(nested[2] ?? ''));
			continue;
		}
		const [, key, raw] = /^([\w-]+):\s*(.*)$/.exec(line) ?? [];
		block = !raw ? key : undefined;
		if (key && raw && SCALARS.has(key)) {
			const value = unquote(raw);
			if (value) scalars[key] = value;
		}
	}
	return {
		...scalars,
		...(permissions.length && { permissions }),
		...(navigation.size && { navigation: Object.fromEntries(navigation) }),
	};
}
