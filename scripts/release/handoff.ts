import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_ARCHIVE } from '../docs/snapshots/archive.ts';
import { entries, localPath, MAX_FILE_BYTES, readBytes } from '../docs/snapshots/files.ts';
import { MAX_METADATA_BYTES, metadataBytes, sha256 } from '../docs/snapshots/manifest.ts';
import { annotation, releaseAsset, releaseProof } from '../docs/snapshots/provenance.ts';
import { verifyDryRunCode } from './dry-run-code.ts';

/** Pin the four recovery files and documentation inputs independently of the artifact itself. */
export function handoffDigest(directory: string, env: NodeJS.ProcessEnv): string {
	const { RELEASE_TAG: tag = '', TESTED_COMMIT: sha, BASE: base, INDEX: index } = env;
	if ((base !== '/' && base !== '/lore') || !index || !/^[a-f0-9]{64}$/.test(index)) {
		throw new Error('Missing or invalid documentation preflight result.');
	}
	const root = localPath(directory);
	const asset = releaseAsset(tag);
	const files = [asset, 'annotation.txt', 'candidate.bundle', 'release-notes.md'];
	const names = entries(root, files.length);
	if (!files.every((name) => names.includes(name))) throw new Error('Incomplete release handoff.');

	const message = readBytes(join(root, 'annotation.txt'), MAX_METADATA_BYTES).toString('utf8');
	const proof = releaseProof({ tag, message, object: { type: 'commit', sha } }, tag, base);
	const archive = sha256(readBytes(join(root, asset), MAX_ARCHIVE));
	if (message !== `${annotation(proof)}\n` || archive !== proof.archive) {
		throw new Error('Release files do not match the tested snapshot.');
	}
	const bundle = readBytes(join(root, 'candidate.bundle'), MAX_FILE_BYTES);
	const notes = readBytes(join(root, 'release-notes.md'), MAX_METADATA_BYTES);
	if (!bundle.length || !notes.length) throw new Error('Empty release bundle or notes.');
	return sha256(metadataBytes({ proof, index, bundle: sha256(bundle), notes: sha256(notes) }));
}

/** Recheck the dispatch in the write-enabled job before Git reads any downloaded objects. */
export function verifyHandoff(directory: string, env: NodeJS.ProcessEnv): string {
	if (env.DRY_RUN !== 'false' || env.GITHUB_RUN_ATTEMPT !== '1') {
		throw new Error('Publication requires a fresh real release dispatch.');
	}
	verifyDryRunCode(env);
	if (
		!/^[a-f0-9]{64}$/.test(env.CANDIDATE_DIGEST ?? '') ||
		env.NPM_DIGEST !== env.CANDIDATE_DIGEST
	) {
		throw new Error('Native npm verification did not match the release manifests.');
	}
	if (!env.EXPECTED_DIGEST || env.EXPECTED_DIGEST !== handoffDigest(directory, env)) {
		throw new Error('Release handoff differs from the verified candidate.');
	}
	return join(directory, releaseAsset(env.RELEASE_TAG ?? ''));
}

function main(): void {
	const { RUNNER_TEMP: temp, GITHUB_OUTPUT: output } = process.env;
	if (!temp || !output) throw new Error('Missing release runner context.');
	const directory = join(temp, 'release-candidate');
	switch (process.argv[2]) {
		case 'seal':
			appendFileSync(output, `digest=${handoffDigest(directory, process.env)}\n`);
			break;
		case 'verify':
			appendFileSync(output, `asset=${verifyHandoff(directory, process.env)}\n`);
			break;
		default:
			throw new Error('Expected seal or verify.');
	}
}

if (import.meta.main) main();
