import { appendFileSync } from 'node:fs';
import { sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag } from '../docs/snapshots/versions.ts';
import { dryRunTarget } from './dry-run-candidate.ts';
import { npmArtifact, npmEvidence, npmRequested } from './npm-dry-run.ts';

function releaseEvidence(env: NodeJS.ProcessEnv) {
	const evidence = npmEvidence(env);
	if (npmRequested(env.NPM_REQUESTED) !== (evidence.mode !== 'disabled')) {
		throw new Error('Resolved npm method does not match the Publish npm package checkbox.');
	}
	return evidence;
}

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
	const { mode, integrity } = releaseEvidence(env);
	const evidence = JSON.stringify([sha, increment, tag, mode, integrity]);
	return sha256(Buffer.from(evidence)).slice(0, 16);
}

export function verifyDryRunCode(env: NodeJS.ProcessEnv): void {
	if (env.DRY_RUN_CODE !== dryRunCode(env)) {
		throw new Error(
			'Invalid dry_run_code. Repeat the main dry run with the same increment and npm checkbox. Review the detected npm method.',
		);
	}
}

/** Missing or skipped builds must not produce a success report, even if the caller succeeded. */
function requireMatchingChecks(env: NodeJS.ProcessEnv): void {
	const { CANDIDATE_DIGEST: digest, DOCS_DIGEST, AMD64_DIGEST, ARM64_DIGEST, NPM_DIGEST } = env;
	if (
		!digest ||
		!/^[a-f0-9]{64}$/.test(digest) ||
		[DOCS_DIGEST, AMD64_DIGEST, ARM64_DIGEST, NPM_DIGEST].some((value) => value !== digest)
	) {
		throw new Error('Docs, both Docker platforms and npm must verify the same candidate.');
	}
}

const NPM_SUMMARY = {
	disabled: 'Disabled. Package tested only.',
	bootstrap:
		'Enabled (`bootstrap`). No public package found. Staging requires `NPM_BOOTSTRAP_TOKEN`, then maintainer approval on npm with 2FA.',
	publish:
		'Enabled (`publish`). Existing package eligible for a newer version. Requires npm trusted publishing via GitHub OIDC.',
};

/** Report the same verified candidate on every branch, with a copyable code only on main. */
export function reportDryRun(env: NodeJS.ProcessEnv, log: (line: string) => void): void {
	const { GITHUB_STEP_SUMMARY: summary, INCREMENT: increment } = env;
	if (!summary) throw new Error('Missing dry-run job summary.');
	const { commit, version } = dryRunTarget(env);
	requireMatchingChecks(env);
	const { mode, integrity } = releaseEvidence(env);
	const code = env.GITHUB_REF === 'refs/heads/main' ? dryRunCode(env) : undefined;
	const checks = [
		`## Release dry run — v${version}`,
		'',
		`- ✓ Release candidate at \`${commit}\``,
		'- ✓ Cloudflare docs verification',
		'- ✓ Docker build and smoke test: `linux/amd64`',
		'- ✓ Docker build and smoke test: `linux/arm64`',
		'- ✓ npm on Intel macOS: installed CLI, MCP, upgrade and removal',
		`- npm publication: ${NPM_SUMMARY[mode]}`,
		`- npm integrity: \`${integrity}\``,
		'',
		'Review the changelog in **Verify release candidate → Prepare bumped candidate in the runner**.',
		'',
	];
	if (code) {
		checks.push(
			`### Dry-run confirmation code for main (${increment})`,
			'',
			'```text',
			code,
			'```',
		);
	} else {
		checks.push('Run the dry run on `main` to receive a confirmation code.');
	}
	appendFileSync(summary, `${checks.join('\n')}\n`);
	if (code) {
		log(`dry_run_code=${code}`);
		log(`::notice title=Dry-run confirmation code::v${version} on main (${increment}): ${code}`);
	}
}

function main(): void {
	const action = process.argv[2];
	if (action === 'verify') {
		verifyDryRunCode(process.env);
		if (process.env.PUBLISH_NPM !== 'disabled') {
			const output = process.env.GITHUB_OUTPUT;
			if (!output) throw new Error('Missing npm handoff output.');
			appendFileSync(output, `artifact=${npmArtifact(process.env)}\n`);
		}
		return;
	}
	if (action !== 'report') throw new Error('Expected report or verify.');
	reportDryRun(process.env, (line) => process.stdout.write(`${line}\n`));
}

if (import.meta.main) main();
