import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { OpenCodeEvidence } from '../../diagnostics/types.ts';
import { inspectFile } from '../configuration.ts';

function globalDirectory() {
	const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
	if (!isAbsolute(base)) throw new Error('Expected absolute configuration directory.');
	return join(base, 'opencode');
}

type Configuration = Pick<OpenCodeEvidence, 'globalFile'> &
	(ReturnType<typeof inspectFile> | { state: 'ambiguous' | 'unknown' });

/** Inspect one file. Multiple global files require an explicit choice rather than a guessed merge. */
export function configuration(file?: string): Configuration {
	if (file !== undefined) return inspectFile(file, 'jsonc');
	let found: Configuration = { state: 'missing' };
	try {
		const directory = globalDirectory();
		for (const globalFile of ['opencode.json', 'opencode.jsonc'] as const) {
			const result = inspectFile(join(directory, globalFile), 'jsonc');
			if (result.state === 'missing') continue;
			if (found.state !== 'missing') return { state: 'ambiguous' };
			found = { ...result, globalFile };
		}
		return found;
	} catch {
		return { state: 'unknown' };
	}
}
