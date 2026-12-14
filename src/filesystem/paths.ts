import { win32 } from 'node:path';
import type { Policy } from '../policy/types.ts';

function folded(path: string) {
	return path.normalize('NFC').toLowerCase();
}

/** Apply exclusions to whole segments and root-relative subtrees, including case aliases. */
export function isExcluded(path: string, policy: Policy): boolean {
	const normalized = folded(path);
	const parts = normalized.split('/');
	return policy.excludedPaths.some((entry) => {
		const excluded = folded(entry);
		return (
			parts.includes(excluded) || normalized === excluded || normalized.startsWith(`${excluded}/`)
		);
	});
}

/** Check a single name before assembling any filesystem path. */
export function isVisibleName(name: string): boolean {
	return (
		!!name &&
		name.isWellFormed() &&
		!name.startsWith('.') &&
		!name.includes('\0') &&
		!/[/\\:]/.test(name)
	);
}

/** Check the configured Markdown suffix, independent of the filesystem's case rules. */
export function isMarkdown(name: string, policy: Policy): boolean {
	return policy.allowedExtensions.some((extension) => name.toLowerCase().endsWith(extension));
}

/** Reject unsafe raw segments instead of allowing normalization to erase them. */
export function documentSegments(path: string, policy: Policy): string[] {
	if (typeof path !== 'string' || win32.isAbsolute(path))
		throw new Error('Expected a relative path.');
	const parts = path.split('/');
	if (!parts.every(isVisibleName) || isExcluded(path, policy) || !isMarkdown(path, policy)) {
		throw new Error('Document path is not allowed.');
	}
	return parts;
}
