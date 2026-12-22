import { dirname, extname, join } from 'node:path';

/** Resolve siblings of this module, never a second installation on PATH or in the workspace. */
export function runtimeLayout(filename: string) {
	const src = dirname(filename);
	const extension = extname(filename);
	if (extension !== '.ts' && extension !== '.js') throw new Error('Unknown Lore runtime layout.');
	return Object.freeze({
		packaged: extension === '.js',
		server: join(src, 'mcp', `server${extension}`),
		cli: join(src, 'cli', `main${extension}`),
	});
}

export const RUNTIME = runtimeLayout(import.meta.filename);
