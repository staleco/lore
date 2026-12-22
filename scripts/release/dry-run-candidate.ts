import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_MANIFESTS } from '../ci/check-hygiene.ts';
import { localPath, readBytes } from '../docs/snapshots/files.ts';
import { isRecord, MAX_METADATA_BYTES, metadataBytes, sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag, newestFirst } from '../docs/snapshots/versions.ts';
import { syncWorkspaceVersions } from './sync-workspace-versions.ts';

/** Unpublished versions are valid only for read-only builds of the dispatched branch. */
export function dryRunTarget(env: NodeJS.ProcessEnv) {
	const { GITHUB_SHA: commit, RELEASE_TAG: tag } = env;
	if (env.DRY_RUN !== 'true' || !env.GITHUB_REF?.startsWith('refs/heads/')) {
		throw new Error('An unpublished candidate requires a branch dry run.');
	}
	if (!commit || !/^[a-f0-9]{40}$/.test(commit) || /^0+$/.test(commit) || !isReleaseTag(tag)) {
		throw new Error('Expected a dispatch SHA and stable candidate tag.');
	}
	return { commit, version: tag.slice(1) };
}

function readManifest(path: string) {
	const value: unknown = JSON.parse(readBytes(path, MAX_METADATA_BYTES).toString('utf8'));
	if (!isRecord(value) || value.private !== true || typeof value.version !== 'string') {
		throw new Error('Expected a private versioned manifest.');
	}
	return { ...value, version: value.version };
}

/** Compare manifest contents independently of Commitizen and Biome whitespace changes. */
function candidate(root: string, env: NodeJS.ProcessEnv, mode: 'pin' | 'restore') {
	const { commit, version } = dryRunTarget(env);
	const path = localPath(join(root, 'package.json'));
	const manifest = readManifest(path);
	const previous = mode === 'restore' ? manifest.version : env.PREVIOUS_VERSION;
	if (
		!previous ||
		(previous !== '0.0.0' && !isReleaseTag(`v${previous}`)) ||
		newestFirst(`v${version}`, `v${previous}`) >= 0
	) {
		throw new Error('Expected a version newer than the previous release.');
	}
	const manifests = [
		manifest,
		...WORKSPACE_MANIFESTS.map((file) => readManifest(localPath(join(root, file)))),
	];
	const expected = mode === 'restore' ? previous : version;
	if (manifests.some((pkg) => pkg.version !== expected)) {
		throw new Error('Candidate manifests disagree with the expected version.');
	}
	const bumped = manifests.map((pkg) => ({ ...pkg, version }));
	const digest = sha256(metadataBytes({ commit, previous, manifests: bumped }));
	return { path, manifest: { ...manifest, version }, previous, digest };
}

/** Pin what Release actually prepared, including the version before the file-only bump. */
export function pinCandidate(root: string, env: NodeJS.ProcessEnv): string {
	return candidate(root, env, 'pin').digest;
}

/** Reproduce only the version edits in a fresh runner, after checking all three manifests. */
export function restoreCandidate(root: string, env: NodeJS.ProcessEnv): string {
	const { digest, previous, path, manifest } = candidate(root, env, 'restore');
	if (digest !== env.CANDIDATE_DIGEST) throw new Error('Dry-run candidate mismatch.');
	writeFileSync(path, `${JSON.stringify(manifest, null, '\t')}\n`);
	syncWorkspaceVersions(root);
	return previous;
}

if (import.meta.main) {
	const output = process.env.GITHUB_OUTPUT;
	if (!output) throw new Error('Missing runner output.');
	const root = process.cwd();
	switch (process.argv[2]) {
		case 'pin':
			appendFileSync(output, `digest=${pinCandidate(root, process.env)}\n`);
			break;
		case 'restore':
			appendFileSync(output, `previous=${restoreCandidate(root, process.env)}\n`);
			break;
		default:
			throw new Error('Expected pin or restore.');
	}
}
