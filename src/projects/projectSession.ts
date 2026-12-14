import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { loadPolicy } from '../policy/loadPolicy.ts';

interface Binding {
	readonly policyPath: string;
	readonly docsRoot?: string;
	readonly readOnly?: boolean;
}

/** Bind a trusted explicit configuration to one directory for the life of the session. */
export function createProjectSession(binding: Binding) {
	const { docsRoot, policy } = loadPolicy(binding.policyPath);
	if (binding.docsRoot !== undefined) {
		if (!isAbsolute(binding.docsRoot) || realpathSync.native(binding.docsRoot) !== docsRoot) {
			throw new Error('Conflicting documentation roots.');
		}
	}
	const stats = statSync(docsRoot, { bigint: true });
	if (!stats.isDirectory()) throw new Error('Expected a documentation directory.');
	const { readOnly = true } = binding;
	if (typeof readOnly !== 'boolean') throw new Error('Invalid access mode.');
	return Object.freeze({
		docsRoot,
		policy,
		readOnly,
		rootDevice: stats.dev,
		rootInode: stats.ino,
	});
}

/** Runtime-validated project context shared by document operations. */
export type ProjectSession = ReturnType<typeof createProjectSession>;
