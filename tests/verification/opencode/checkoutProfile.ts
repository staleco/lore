import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sameVersion } from '../../../src/filesystem/confinement.ts';
import { inspect, owned } from '../../../src/registry/location.ts';
import { storedPath } from '../../../src/registry/paths.ts';
import { CHECKOUT_CWD, type CheckoutTrial } from './checkoutProbe.ts';
import type { Fixtures, Target } from './fixtures.ts';

const ROOT = join(import.meta.dirname, '../../..');
const MAX_PARAMETERS = 128;
const MAX_MODULE_BYTES = 64n * 1024n;

// Review changes to the import graph explicitly. Never expand permissions by scanning the checkout.
const BINDING_FILES = [
	'package.json',
	'src/configuration/json.ts',
	'src/filesystem/confinement.ts',
	'src/filesystem/paths.ts',
	'src/policy/loadPolicy.ts',
	'src/policy/validation.ts',
	'src/projects/bindingAssertion.ts',
	'src/projects/projectSession.ts',
	'src/projects/resolveProject.ts',
	'src/projects/verifyBinding.ts',
	'src/projects/workspace.ts',
	'src/registry/bindings.ts',
	'src/registry/errors.ts',
	'src/registry/location.ts',
	'src/registry/lock.ts',
	'src/registry/paths.ts',
	'src/registry/privateFile.ts',
	'src/registry/publication.ts',
	'src/registry/storage.ts',
	'src/registry/types.ts',
	'src/registry/validation.ts',
] as const;

export const CHECKOUT_FILES = [
	...BINDING_FILES,
	'tests/helpers/openCodeContext.ts',
	'src/clients/opencode/conversations.ts',
	'src/clients/opencode/launch.ts',
	'src/clients/opencode/plugin.ts',
	'src/clients/opencode/session.ts',
	'src/clients/opencode/workspace.ts',
	'src/mcp/types.ts',
] as const;

// Read-only servers still import the full engine. Source access grants no document writes.
export const MCP_FILES = [
	...BINDING_FILES,
	'src/core/decisions/lookup.ts',
	'src/core/decisions/numbering.ts',
	'src/core/documentEngine.ts',
	'src/core/documents/anchors.ts',
	'src/core/documents/audit.ts',
	'src/core/documents/describe.ts',
	'src/core/documents/discovery.ts',
	'src/core/documents/edit.ts',
	'src/core/documents/list.ts',
	'src/core/documents/read.ts',
	'src/core/documents/search.ts',
	'src/core/documents/write.ts',
	'src/core/frontmatter/parseFrontmatter.ts',
	'src/filesystem/readFile.ts',
	'src/filesystem/writeFile.ts',
	'src/mcp/arguments.ts',
	'src/mcp/errors.ts',
	'src/mcp/initialize.ts',
	'src/mcp/prompts.ts',
	'src/mcp/protocol.ts',
	'src/mcp/server.ts',
	'src/mcp/startup.ts',
	'src/mcp/toolSchemas.ts',
	'src/mcp/tools.ts',
	'src/mcp/transport.ts',
	'src/mcp/types.ts',
	'src/runtime.ts',
	'src/skills/catalog.ts',
	'src/skills/render.ts',
	'src/telemetry/config.ts',
	'src/telemetry/events.ts',
	'src/telemetry/posthog.ts',
	'src/telemetry/preference.ts',
	'src/telemetry/telemetry.ts',
	'src/version.ts',
] as const;

function source(path: string) {
	assert(storedPath(path) && realpathSync.native(path) === path);
	const file = inspect(path);
	assert(file);
	assert(file.isFile() && owned(file) && file.nlink === 1n);
	assert((file.mode & 0o6022n) === 0n && file.size > 0n && file.size <= MAX_MODULE_BYTES);
	return file;
}

/** Check the same trusted files at preparation, immediately before launch and after closure. */
function sources(names: readonly string[]) {
	const paths = names.map((name) => join(ROOT, name));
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
function metadataPaths(data: Fixtures, reads: string[], targets: Target[]) {
	const metadata = new Set<string>(['/']);
	ancestors(data.directory, metadata, true);
	for (const file of reads) ancestors(dirname(file), metadata);
	for (const { workspace, checkout, registration } of targets) {
		ancestors(workspace, metadata);
		metadata.add(join(workspace, '.git'));
		metadata.add(join(checkout, '.git'));
		metadata.add(registration.docsRoot);
	}
	return metadata;
}

/** Only the adapter probe visits inactive locations and reads both policies. */
export function checkoutProfile(data: Fixtures, trial: CheckoutTrial) {
	const { paths, verify } = sources(CHECKOUT_FILES);
	const reads = [
		...paths,
		join(data.env.HOME, 'checkout.mts'),
		join(data.directory, 'projects.json'),
		data.atlas.registration.policyPath,
		data.meridian.registration.policyPath,
	];
	// macOS getcwd can open "." for reading. Keep the home itself metadata-only.
	if (trial === 'checkout-cwd') {
		const cwd = join(data.env.HOME, CHECKOUT_CWD);
		data.tree.checkParent(cwd);
		reads.push(cwd);
	}
	const metadata = metadataPaths(data, reads, [data.atlas, data.meridian]);
	for (const path of data.denied) ancestors(path, metadata);
	metadata.add(join(data.atlas.workspace, 'nested/.git'));
	metadata.add(join(data.tree.root, 'offline/.git'));
	metadata.add(join(data.tree.root, 'offline/missing.json'));
	return { ...parameters(reads, metadata), root: ROOT, verify };
}

/** Share one source snapshot, never the other project's policy, marker or document grants. */
export function mcpProfiles(data: Fixtures) {
	const { paths, verify } = sources(MCP_FILES);
	const cwd = join(data.env.HOME, CHECKOUT_CWD);
	data.tree.checkParent(cwd);
	function profile(target: Target) {
		assert(target === data.atlas || target === data.meridian);
		const reads = [
			...paths,
			cwd,
			join(data.directory, 'projects.json'),
			target.registration.policyPath,
			...target.documents,
		];
		const metadata = metadataPaths(data, reads, [target]);
		for (const path of reads) metadata.delete(path);
		return parameters(reads, metadata);
	}
	return { profile, verify };
}

/** Keep paths out of the policy text, including paths containing spaces or sandbox syntax. */
function parameters(reads: string[], metadata: Set<string>) {
	const node = realpathSync.native(process.execPath);
	const args = ['-D', `NODE=${node}`];
	function literal(path: string) {
		const index = args.length / 2;
		assert(index < MAX_PARAMETERS && storedPath(path));
		args.push('-D', `PATH${index}=${path}`);
		return `(literal (param "PATH${index}"))`;
	}
	const files = reads.map(literal);
	const markers = [...metadata].map(literal);
	const rules = `(allow file-read-data file-read-metadata ${files.join(' ')})
(allow file-read-metadata ${markers.join(' ')})`;
	return { args, rules, node };
}
