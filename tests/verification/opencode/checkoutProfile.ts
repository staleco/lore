import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sameVersion } from '../../../src/filesystem/confinement.ts';
import { inspect, owned } from '../../../src/registry/location.ts';
import { storedPath } from '../../../src/registry/paths.ts';
import type { Fixtures } from './fixtures.ts';

const ROOT = join(import.meta.dirname, '../../..');
const MAX_PARAMETERS = 128;
const MAX_MODULE_BYTES = 64n * 1024n;

// Review changes to the import graph explicitly. Never expand permissions by scanning the checkout.
export const CHECKOUT_FILES = [
	'package.json',
	'tests/helpers/openCodeContext.ts',
	'src/clients/opencode/launch.ts',
	'src/clients/opencode/plugin.ts',
	'src/clients/opencode/workspace.ts',
	'src/configuration/json.ts',
	'src/filesystem/confinement.ts',
	'src/filesystem/paths.ts',
	'src/policy/loadPolicy.ts',
	'src/policy/validation.ts',
	'src/projects/projectSession.ts',
	'src/projects/resolveProject.ts',
	'src/projects/verifyBinding.ts',
	'src/projects/workspace.ts',
	'src/registry/bindings.ts',
	'src/registry/errors.ts',
	'src/registry/location.ts',
	'src/registry/lock.ts',
	'src/registry/paths.ts',
	'src/registry/publication.ts',
	'src/registry/storage.ts',
	'src/registry/types.ts',
	'src/registry/validation.ts',
] as const;

function source(path: string) {
	assert(storedPath(path) && realpathSync.native(path) === path);
	const file = inspect(path);
	assert(file && file.isFile() && owned(file) && file.nlink === 1n);
	assert((file.mode & 0o6022n) === 0n && file.size > 0n && file.size <= MAX_MODULE_BYTES);
	return file;
}

/** Check the same trusted files at preparation, immediately before launch and after closure. */
function sources() {
	const paths = CHECKOUT_FILES.map((name) => join(ROOT, name));
	const files = paths.map((path) => ({ path, original: source(path) }));
	function verify() {
		for (const { path, original } of files) {
			const current = source(path);
			assert(sameVersion(original, current) && original.birthtimeNs === current.birthtimeNs);
		}
	}
	return { paths, verify };
}

function ancestors(path: string, metadata: Set<string>, registry = false) {
	for (let part = path; part !== dirname(part); part = dirname(part)) {
		if (!registry && metadata.has(part)) return;
		metadata.add(part);
		if (registry) metadata.add(join(part, '.git'));
		assert(metadata.size <= MAX_PARAMETERS);
	}
}

/** Only registry components and candidate workspace boundaries need marker lookups. */
function metadataPaths(data: Fixtures, reads: string[]) {
	const metadata = new Set<string>(['/']);
	ancestors(data.directory, metadata, true);
	for (const file of reads) ancestors(dirname(file), metadata);
	for (const { workspace, checkout, registration } of [data.atlas, data.meridian]) {
		ancestors(workspace, metadata);
		metadata.add(join(workspace, '.git'));
		metadata.add(join(checkout, '.git'));
		metadata.add(registration.docsRoot);
	}
	for (const path of data.denied) ancestors(path, metadata);
	metadata.add(join(data.atlas.workspace, 'nested/.git'));
	metadata.add(join(data.tree.root, 'offline/.git'));
	metadata.add(join(data.tree.root, 'offline/missing.json'));
	return metadata;
}

/** Keep paths out of the policy text, including paths containing spaces or sandbox syntax. */
export function checkoutProfile(data: Fixtures) {
	const { paths, verify } = sources();
	const reads = [
		...paths,
		join(data.env.HOME, 'checkout.mts'),
		join(data.directory, 'projects.json'),
		data.atlas.registration.policyPath,
		data.meridian.registration.policyPath,
	];
	const node = realpathSync.native(process.execPath);
	const args = ['-D', `NODE=${node}`];
	function literal(path: string) {
		const index = args.length / 2;
		assert(index < MAX_PARAMETERS && storedPath(path));
		args.push('-D', `PATH${index}=${path}`);
		return `(literal (param "PATH${index}"))`;
	}
	const files = reads.map(literal);
	const metadata = [...metadataPaths(data, reads)].map(literal);
	const rules = `(allow file-read-data file-read-metadata ${files.join(' ')})
(allow file-read-metadata ${metadata.join(' ')})`;
	return { args, rules, node, root: ROOT, verify };
}
