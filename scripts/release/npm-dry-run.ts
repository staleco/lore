import { appendFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { entries, readBytes } from '../docs/snapshots/files.ts';
import { sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag } from '../docs/snapshots/versions.ts';
import {
	MAX_PACKAGE_BYTES,
	packageFilename,
	packageIntegrity,
	PackagingError,
	releaseProjectToken,
} from './npmPackage.ts';

/** The Release checkbox is distinct from the method confirmed for a tag dispatch. */
export function npmRequested(value: string | undefined): boolean {
	if (value !== 'true' && value !== 'false')
		throw new Error('Expected a Boolean publish_npm input.');
	return value === 'true';
}

export function npmMode(value: string | undefined) {
	if (value === 'disabled' || value === 'bootstrap' || value === 'publish') return value;
	throw new Error('Missing or invalid resolved npm method.');
}

export function npmEvidence(env: NodeJS.ProcessEnv) {
	const mode = npmMode(env.PUBLISH_NPM);
	const integrity = env.NPM_INTEGRITY;
	if (!integrity || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
		throw new Error('Missing or invalid npm smoke digest.');
	}
	return { mode, integrity } as const;
}

/** Only a confirmed live Release uploads a package under this immutable cross-run name. */
export function npmArtifact(env: NodeJS.ProcessEnv) {
	const { RELEASE_TAG: tag, TESTED_COMMIT: commit } = env;
	const { mode, integrity } = npmEvidence(env);
	if (mode === 'disabled' || !isReleaseTag(tag) || !commit || !/^[a-f0-9]{40}$/.test(commit)) {
		throw new Error('Expected npm publication for a tested release commit.');
	}
	const digest = sha256(Buffer.from(JSON.stringify([tag, commit, mode, integrity])));
	return `npm-${mode}-${tag}-${digest}`;
}

/** Bind the exact file to the separately transmitted smoke result before npm can read it. */
export function npmHandoff(directory: string, version: string, expected: string) {
	const filename = packageFilename(version);
	if (entries(directory, 1)[0] !== filename) throw new Error('Unexpected npm artifact.');
	const path = join(directory, filename);
	const bytes = readBytes(path, MAX_PACKAGE_BYTES);
	const integrity = packageIntegrity(bytes);
	if (!bytes.length || integrity !== expected) {
		throw new Error('Tarball differs from the tested package.');
	}
	return { path, integrity };
}

/** Export only after the complete lifecycle and disposal have succeeded. */
if (import.meta.main) {
	const { smokeNpm } = await import('./npmSmoke/runner.ts');
	const { SmokeFailure } = await import('./npmSmoke/environment.ts');
	const { saveCandidate } = await import('./package-npm.ts');
	try {
		const { RUNNER_TEMP: temp, GITHUB_OUTPUT: output } = process.env;
		if (!temp || !output) throw new Error('Missing runner context.');
		const token = releaseProjectToken(process.env.POSTHOG_PROJECT_TOKEN);
		const candidate = smokeNpm((line) => process.stdout.write(`${line}\n`), token);
		const { path, integrity } = saveCandidate(realpathSync(temp), candidate);
		appendFileSync(output, `path=${path}\nintegrity=${integrity}\n`);
	} catch (error) {
		const detail =
			error instanceof SmokeFailure || error instanceof PackagingError
				? error.message
				: 'Could not export the tested npm package.';
		process.stderr.write(`${detail}\n`);
		process.exitCode = 1;
	}
}
