import {
	closeSync,
	constants,
	fstatSync,
	mkdirSync,
	openSync,
	readSync,
	realpathSync,
	type BigIntStats,
} from 'node:fs';
import { join } from 'node:path';
import { sameVersion } from '../filesystem/confinement.ts';
import { DEFAULT_DOCS_ROOT, DOCS_DIRNAME, POLICY_FILENAME } from '../policy/starter.ts';
import { validatePolicy } from '../policy/validation.ts';
import { inspect, sameFile } from '../registry/location.ts';
import { separate } from '../registry/paths.ts';
import { publish } from '../registry/publication.ts';
import { MAX_POLICY_BYTES } from './verifyBinding.ts';
import { canonicalWorkspace } from './workspace.ts';

/** Inspect only the policy itself. Never follow a custom docsRoot to create directories. */
function usesDefaultRoot(file: string, original: BigIntStats) {
	if (!original.isFile() || original.nlink !== 1n || original.size > MAX_POLICY_BYTES) {
		throw new Error('Unsafe policy.');
	}
	const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		if (!sameVersion(original, fstatSync(fd, { bigint: true }))) throw new Error('Changed policy.');
		const bytes = Buffer.alloc(Number(original.size));
		if (readSync(fd, bytes) !== bytes.length) throw new Error('Incomplete policy.');
		const { docsRoot } = validatePolicy(JSON.parse(bytes.toString('utf8')));
		return docsRoot === DEFAULT_DOCS_ROOT || docsRoot === DOCS_DIRNAME;
	} finally {
		closeSync(fd);
	}
}

function checkDirectory(path: string, expected: BigIntStats) {
	if (
		!expected.isDirectory() ||
		!sameFile(expected, inspect(path)) ||
		realpathSync.native(path) !== path
	) {
		throw new Error('Unsafe or changed directory.');
	}
}

/** Pin the requested directory and both fixed targets before creating any files. */
export function prepareScaffold(cwd: string, registry: string) {
	const directory = canonicalWorkspace(cwd);
	separate(registry, directory);
	const stats = inspect(directory);
	if (!stats?.isDirectory()) throw new Error('Missing project directory.');
	const file = join(directory, POLICY_FILENAME);
	const policy = inspect(file);
	const docs = !policy || usesDefaultRoot(file, policy) ? join(directory, DOCS_DIRNAME) : undefined;
	const originalDocs = docs ? inspect(docs) : undefined;
	if (docs && originalDocs) checkDirectory(docs, originalDocs);

	const check = () => {
		checkDirectory(directory, stats);
		const current = inspect(file);
		if (policy ? !current || !sameVersion(policy, current) : current !== undefined) {
			throw new Error('Changed policy.');
		}
	};

	const create = (template: Buffer) => {
		check();
		if (!docs) return;
		if (!originalDocs) mkdirSync(docs);
		const root = originalDocs ?? inspect(docs);
		if (!root) throw new Error('Missing documentation directory.');
		const checkTargets = () => {
			check();
			checkDirectory(docs, root);
		};
		checkTargets();
		if (!policy) publish({ directory, file, stats }, template, undefined, checkTargets);
	};

	return { file, docs, createPolicy: !policy, createDocs: !!docs && !originalDocs, create };
}
