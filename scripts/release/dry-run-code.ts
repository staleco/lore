import { appendFileSync } from 'node:fs';
import { sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag } from '../docs/snapshots/versions.ts';

/** Match the dispatch revision, not the new commit created only during a real release. */
export function dryRunCode(env: NodeJS.ProcessEnv): string {
	const { GITHUB_REF: ref, GITHUB_SHA: sha, INCREMENT: increment, RELEASE_TAG: tag } = env;
	if (ref !== 'refs/heads/main' || !sha || !/^[a-f0-9]{40}$/.test(sha)) {
		throw new Error('Dry-run confirmation requires a main revision.');
	}
	if (
		!increment ||
		!['AUTO', 'PATCH', 'MINOR', 'MAJOR'].includes(increment) ||
		!isReleaseTag(tag)
	) {
		throw new Error('Expected a release increment and stable candidate tag.');
	}
	// A short, reproducible confirmation for the operator, not proof of an Actions run.
	return sha256(Buffer.from(JSON.stringify([sha, increment, tag]))).slice(0, 16);
}

export function verifyDryRunCode(env: NodeJS.ProcessEnv): void {
	if (env.DRY_RUN_CODE !== dryRunCode(env)) {
		throw new Error('Invalid dry_run_code. Repeat the dry run on main with this increment.');
	}
}

/** Missing or skipped builds must not produce confirmation, even if the caller succeeded. */
export function verifiedDryRunCode(env: NodeJS.ProcessEnv): string {
	const { CANDIDATE_DIGEST: digest, PAGES_DIGEST, AMD64_DIGEST, ARM64_DIGEST } = env;
	if (
		!digest ||
		!/^[a-f0-9]{64}$/.test(digest) ||
		[PAGES_DIGEST, AMD64_DIGEST, ARM64_DIGEST].some((value) => value !== digest)
	) {
		throw new Error('Pages and both Docker platforms must verify the same candidate.');
	}
	return dryRunCode(env);
}

function main(): void {
	const { GITHUB_STEP_SUMMARY: summary, RELEASE_TAG: tag, INCREMENT: increment } = process.env;
	const action = process.argv[2];
	if (action === 'verify') {
		verifyDryRunCode(process.env);
		return;
	}
	if (action !== 'issue' || !summary) {
		throw new Error('Expected issue with a job summary or verify.');
	}
	const code = verifiedDryRunCode(process.env);
	appendFileSync(
		summary,
		`## Verified ${tag} on main (${increment})\n\n` +
			'Copy this `dry_run_code` for the same revision and increment:\n\n' +
			`\`\`\`text\n${code}\n\`\`\`\n`,
	);
}

if (import.meta.main) main();
