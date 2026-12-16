import { dirname, join } from 'node:path';
import { expect } from 'vitest';

const ROOT = join(import.meta.dirname, '../../..');

/** Resolve the literal parameter references in the generated policy, not just the argument list. */
export function checkReadOnlyProfile(args: string[], root: string) {
	const profile = args[args.indexOf('-p') + 1];
	if (!profile) throw new Error('Missing sandbox profile.');
	expect(profile).toContain('(deny default)');
	expect(profile).not.toContain(ROOT);
	expect(profile).not.toContain(root);
	expect(profile).not.toMatch(/process-fork|network-|file-write-(?!data)/);
	expect(profile.match(/\(subpath [^)]+\)/g)).toEqual([
		'(subpath "/usr/lib")',
		'(subpath "/System/Library")',
	]);
	const lines = profile.split('\n');
	expect(lines.filter((line) => line.includes('file-write'))).toEqual([
		'(allow file-read* file-write-data (literal "/dev/null"))',
	]);
	const params = new Map<string, string>();
	for (const arg of args) {
		const index = arg.indexOf('=');
		if (index > 0) params.set(arg.slice(0, index), arg.slice(index + 1));
	}
	function grants(prefix: string) {
		const line = lines.find((rule) => rule.startsWith(prefix)) ?? '';
		return [...line.matchAll(/\(literal \(param "(PATH\d+)"\)\)/g)].map((match) =>
			params.get(match[1] ?? ''),
		);
	}
	const metadata = grants('(allow file-read-metadata');
	for (let path = join(root, 'home/.config/lore'); path !== '/'; path = dirname(path)) {
		expect(metadata).toContain(path);
		expect(metadata).toContain(join(path, '.git'));
	}
	expect(metadata).not.toContain(join(ROOT, '.git'));
	expect(metadata).not.toContain(join(root, 'opencode.json'));
	return { reads: grants('(allow file-read-data file'), metadata };
}
