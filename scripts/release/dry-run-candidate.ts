import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_MANIFESTS } from '../ci/check-hygiene.ts';
import { localPath, readBytes } from '../docs/snapshots/files.ts';
import { isRecord, MAX_METADATA_BYTES, metadataBytes, sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag, newestFirst } from '../docs/snapshots/versions.ts';
import { syncWorkspaceVersions } from './sync-workspace-versions.ts';

const BASELINE = '0.0.0';
const FIRST_RELEASE = '0.1.1';

/** npm permanently reserves the withdrawn 0.1.0. Only the baseline needs an explicit version. */
export function bumpArgument(previous: string, increment: string | undefined): string {
	if (previous === BASELINE) {
		if (increment !== 'AUTO') {
			throw new Error(`Choose AUTO for the first release v${FIRST_RELEASE}.`);
		}
		return FIRST_RELEASE;
	}
	if (!isReleaseTag(`v${previous}`)) throw new Error('Invalid previous release version.');
	if (increment === 'AUTO') return '';
	if (increment === 'PATCH' || increment === 'MINOR' || increment === 'MAJOR') {
		return `--increment=${increment}`;
	}
	throw new Error('Unsupported release increment.');
}

function candidateTarget(env: NodeJS.ProcessEnv) {
	const { GITHUB_SHA: commit, RELEASE_TAG: tag } = env;
	if (!commit || !/^[a-f0-9]{40}$/.test(commit) || /^0+$/.test(commit) || !isReleaseTag(tag)) {
		throw new Error('Expected a dispatch SHA and stable candidate tag.');
	}
	return { commit, version: tag.slice(1) };
}

/** Docs and Docker may only restore unpublished versions during branch dry runs. */
export function dryRunTarget(env: NodeJS.ProcessEnv) {
	if (env.DRY_RUN !== 'true' || !env.GITHUB_REF?.startsWith('refs/heads/')) {
		throw new Error('An unpublished candidate requires a branch dry run.');
	}
	return candidateTarget(env);
}

/** Release also repeats the native npm check before pushing its locally prepared commit. */
function releaseTarget(env: NodeJS.ProcessEnv) {
	if (
		env.DRY_RUN === 'false' &&
		env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
		env.GITHUB_REF === 'refs/heads/main' &&
		env.GITHUB_RUN_ATTEMPT === '1'
	) {
		return candidateTarget(env);
	}
	return dryRunTarget(env);
}

function readManifest(path: string) {
	const value: unknown = JSON.parse(readBytes(path, MAX_METADATA_BYTES).toString('utf8'));
	if (!isRecord(value) || value.private !== true || typeof value.version !== 'string') {
		throw new Error('Expected a private versioned manifest.');
	}
	return { ...value, version: value.version };
}

/** Compare manifest contents independently of Commitizen and Biome whitespace changes. */
function candidate(root: string, env: NodeJS.ProcessEnv, mode: 'pin' | 'restore' | 'npm') {
	const { commit, version } = mode === 'restore' ? dryRunTarget(env) : releaseTarget(env);
	const path = localPath(join(root, 'package.json'));
	const manifest = readManifest(path);
	const previous = mode === 'pin' ? env.PREVIOUS_VERSION : manifest.version;
	if (
		!previous ||
		(previous !== BASELINE && !isReleaseTag(`v${previous}`)) ||
		newestFirst(`v${version}`, `v${previous}`) >= 0
	) {
		throw new Error('Expected a version newer than the previous release.');
	}
	if ((previous === BASELINE && version !== FIRST_RELEASE) || version === '0.1.0') {
		throw new Error(`The first release must be v${FIRST_RELEASE}. Version 0.1.0 was withdrawn.`);
	}
	const manifests = [
		manifest,
		...WORKSPACE_MANIFESTS.map((file) => readManifest(localPath(join(root, file)))),
	];
	const expected = mode === 'pin' ? version : previous;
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
export function restoreCandidate(
	root: string,
	env: NodeJS.ProcessEnv,
	mode: 'restore' | 'npm' = 'restore',
): string {
	const { digest, previous, path, manifest } = candidate(root, env, mode);
	if (digest !== env.CANDIDATE_DIGEST) throw new Error('Release candidate mismatch.');
	writeFileSync(path, `${JSON.stringify(manifest, null, '\t')}\n`);
	syncWorkspaceVersions(root);
	return previous;
}

if (import.meta.main) {
	const output = process.env.GITHUB_OUTPUT;
	if (!output) throw new Error('Missing runner output.');
	const root = process.cwd();
	switch (process.argv[2]) {
		case 'bump': {
			const { version } = readManifest(localPath(join(root, 'package.json')));
			const argument = bumpArgument(version, process.env.INCREMENT);
			appendFileSync(output, `previous=${version}\n`);
			// One quoted argument for both Commitizen invocations, or none for normal AUTO.
			process.stdout.write(argument);
			break;
		}
		case 'pin':
			appendFileSync(output, `digest=${pinCandidate(root, process.env)}\n`);
			break;
		case 'restore':
			appendFileSync(output, `previous=${restoreCandidate(root, process.env)}\n`);
			break;
		case 'npm':
			restoreCandidate(root, process.env, 'npm');
			appendFileSync(output, `digest=${process.env.CANDIDATE_DIGEST}\n`);
			break;
		default:
			throw new Error('Expected bump, pin, restore or npm.');
	}
}
