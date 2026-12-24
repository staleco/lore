import { appendFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
	boundedBody,
	type Get,
	githubReader,
	publishedRelease,
	resolveRelease,
} from '../docs/publication/github.ts';
import { isRecord } from '../docs/snapshots/manifest.ts';
import { documentationBase } from '../docs/snapshots/provenance.ts';
import { isReleaseTag, newestFirst } from '../docs/snapshots/versions.ts';
import { npmArtifact, npmEvidence, npmHandoff, type npmMode, npmRequested } from './npm-dry-run.ts';
import { packageManifest } from './npmPackage.ts';

const REGISTRY = 'https://registry.npmjs.org/@staleco%2flore';
const MAX_REGISTRY_BYTES = 4 * 1024 * 1024;
const PLACEHOLDER = '0.0.0-stage';
const { name, version } = packageManifest();
type Mode = ReturnType<typeof npmMode>;

function checkRepository(env: NodeJS.ProcessEnv) {
	if (env.GITHUB_REPOSITORY !== 'staleco/lore' || env.REPOSITORY_VISIBILITY !== 'public') {
		throw new Error('npm provenance requires the public staleco/lore repository.');
	}
}

/** GitHub signs the dispatch SHA. Only the newly published tag can start this job. */
export function npmRequest(env: NodeJS.ProcessEnv, localVersion = version) {
	checkRepository(env);
	const { GITHUB_SHA: commit, GITHUB_REF_NAME: tag, RELEASE_RUN: run } = env;
	const { mode, integrity } = npmEvidence(env);
	if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_RUN_ATTEMPT !== '1') {
		throw new Error('Start a fresh Publish npm package dispatch instead of re-running jobs.');
	}
	if (!isReleaseTag(tag) || env.GITHUB_REF !== `refs/tags/${tag}`) {
		throw new Error('Select the published release tag under Use workflow from, not a branch.');
	}
	if (env.GITHUB_REF_PROTECTED !== 'true') {
		throw new Error('Unprotected release tag. Enable an active GitHub tag ruleset matching v*.');
	}
	if (tag !== `v${localVersion}` || !commit || !/^[a-f0-9]{40}$/.test(commit)) {
		throw new Error('Check the release tag, commit and package version.');
	}
	if (!run || !/^[1-9]\d{0,18}$/.test(run) || mode === 'disabled') {
		throw new Error('Use the original Release run ID and its confirmed npm delivery method.');
	}
	const artifact = npmArtifact({ ...env, RELEASE_TAG: tag, TESTED_COMMIT: commit });
	return { tag, commit, run, mode, integrity, artifact } as const;
}

type NpmTarget = ReturnType<typeof npmRequest>;

/** Reject artifacts from other workflows, attempts or base revisions, including PR builds. */
async function verifyOrigin(target: NpmTarget, get: Get) {
	const run: unknown = JSON.parse((await get(`actions/runs/${target.run}`)).toString());
	const commit: unknown = JSON.parse((await get(`git/commits/${target.commit}`)).toString());
	if (
		!isRecord(run) ||
		String(run.id) !== target.run ||
		run.path !== '.github/workflows/release.yml' ||
		run.event !== 'workflow_dispatch' ||
		run.head_branch !== 'main' ||
		run.run_attempt !== 1 ||
		!isRecord(run.head_repository) ||
		run.head_repository.full_name !== 'staleco/lore' ||
		typeof run.head_sha !== 'string' ||
		!/^[a-f0-9]{40}$/.test(run.head_sha) ||
		!isRecord(commit) ||
		commit.sha !== target.commit ||
		!Array.isArray(commit.parents) ||
		commit.parents.length !== 1 ||
		!isRecord(commit.parents[0]) ||
		commit.parents[0].sha !== run.head_sha
	) {
		throw new Error('The npm artifact must come from the original main Release run.');
	}
}

export async function verifyRelease(target: NpmTarget, get: Get, docsUrl: string) {
	const base = documentationBase(docsUrl);
	const proof = await resolveRelease(get, target.tag, base);
	if (proof.commit !== target.commit) {
		throw new Error('Dispatch SHA differs from the release. Dispatch from the protected tag.');
	}
	await publishedRelease(get, target.tag);
	await verifyOrigin(target, get);
}

/** Only an explicit 404 may indicate a package awaiting first-time setup. */
export async function registryMetadata(request = fetch): Promise<unknown> {
	const response = await request(REGISTRY, {
		headers: { Accept: 'application/vnd.npm.install-v1+json', 'Cache-Control': 'no-cache' },
		redirect: 'error',
		signal: AbortSignal.timeout(15_000),
	});
	if (response.status === 404) {
		await response.body?.cancel();
		return undefined;
	}
	if (response.status !== 200) throw new Error('Unable to check the public npm package.');
	const data: unknown = JSON.parse((await boundedBody(response, MAX_REGISTRY_BYTES)).toString());
	if (!isRecord(data)) throw new Error('Invalid npm response.');
	return data;
}

function inventory(metadata: unknown) {
	if (
		!isRecord(metadata) ||
		metadata.name !== name ||
		!isRecord(metadata.versions) ||
		!isRecord(metadata['dist-tags'])
	) {
		throw new Error('Invalid npm package inventory.');
	}
	return { versions: metadata.versions, latest: metadata['dist-tags'].latest };
}

/** A missing public package never upgrades a normal publish into credential-based staging. */
export function eligible(tag: string, mode: Mode, metadata: unknown) {
	if (!isReleaseTag(tag)) throw new Error('Expected a stable release tag.');
	if (metadata === undefined) {
		if (mode === 'publish') throw new Error('Complete npm package registration before publishing.');
		return false;
	}
	const { versions, latest } = inventory(metadata);
	if (mode === 'bootstrap') throw new Error('Package already registered. Check pending stages.');
	const keys = Object.keys(versions);
	if (!keys.some((key) => key !== PLACEHOLDER)) {
		throw new Error('Verify first-stage approval on npm before another release.');
	}
	if (latest === undefined || latest === PLACEHOLDER) {
		throw new Error('Cannot establish the current npm version.');
	}
	if (typeof latest !== 'string' || !Object.hasOwn(versions, latest)) {
		throw new Error('Invalid npm latest tag.');
	}
	for (const key of keys) {
		if (!isRecord(versions[key])) throw new Error('Invalid npm version entry.');
		if (key === PLACEHOLDER) continue;
		if (key === tag.slice(1)) throw new Error('This npm version already exists.');
		if (!isReleaseTag(`v${key}`) || newestFirst(`v${key}`, tag) < 0) {
			throw new Error('Cannot safely advance npm latest. Check existing versions.');
		}
	}
	return true;
}

export function verifyPublished(metadata: unknown, expected: string, integrity: string) {
	const { versions, latest } = inventory(metadata);
	const entry = versions[expected];
	if (
		latest !== expected ||
		!isRecord(entry) ||
		entry.name !== name ||
		entry.version !== expected ||
		!isRecord(entry.dist) ||
		entry.dist.integrity !== integrity
	) {
		throw new Error('Published npm version, latest or integrity differs from the tested tarball.');
	}
}

async function confirmPublication(integrity: string) {
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			verifyPublished(await registryMetadata(), version, integrity);
			return;
		} catch {
			if (attempt < 3) await delay(5_000);
		}
	}
	throw new Error('Publish may have succeeded. Check the registry before retrying.');
}

async function report(target: NpmTarget) {
	const file = process.env.GITHUB_STEP_SUMMARY;
	if (!file) throw new Error('Missing npm job summary.');
	const summary = [
		`## npm ${target.mode} — ${name}@${version}`,
		`- Release commit: \`${target.commit}\``,
		`- Verified tarball: \`${target.integrity}\``,
	];
	if (target.mode === 'bootstrap') {
		summary.push('- Staged only. Review and approve this exact version on npm with 2FA.');
	} else {
		await confirmPublication(target.integrity);
		summary.push('- Verified the public version, `latest` and integrity on npm.');
	}
	appendFileSync(file, `${summary.join('\n')}\n`);
}

/** Resolve only during Release. Tag delivery must recheck the confirmed method, never switch it. */
export async function resolveNpmMode(
	env: NodeJS.ProcessEnv,
	request: typeof fetch,
	localVersion = version,
): Promise<Mode> {
	const requested = npmRequested(env.NPM_REQUESTED);
	const { RELEASE_TAG: tag, DRY_RUN: dryRun } = env;
	if (dryRun !== 'true' && dryRun !== 'false') throw new Error('Expected a Boolean dry_run input.');
	if (!isReleaseTag(tag) || tag !== `v${localVersion}`) {
		throw new Error('Mismatched npm candidate version.');
	}
	if (requested) checkRepository(env);
	// Every dry run checks the registry, even when the live run will skip delivery.
	if (!requested && dryRun === 'false') return 'disabled';
	const metadata = await registryMetadata(request);
	let mode: Mode = 'disabled';
	if (requested) mode = metadata === undefined ? 'bootstrap' : 'publish';
	eligible(tag, mode, metadata);
	return mode;
}

async function preflight(env: NodeJS.ProcessEnv) {
	const output = env.GITHUB_OUTPUT;
	if (!output) throw new Error('Missing npm preflight output.');
	const mode = await resolveNpmMode(env, fetch);
	appendFileSync(output, `mode=${mode}\n`);
	process.stdout.write(`Resolved npm method: ${mode}.\n`);
}

async function main() {
	const env = process.env;
	const action = process.argv[2];
	if (action === 'preflight') return preflight(env);
	const target = npmRequest(env);
	const { RUNNER_TEMP: temp, GH_TOKEN: token, GITHUB_OUTPUT: output } = env;
	if (!temp || !output) throw new Error('Missing npm runner context.');
	if (action === 'plan' || action === 'authorize') {
		const get = githubReader(env.GITHUB_REPOSITORY ?? '', token ?? '');
		await verifyRelease(target, get, env.DOCS_URL ?? '');
	}
	if (action === 'plan') {
		appendFileSync(output, `artifact=${target.artifact}\n`);
		return;
	}
	const directory = join(realpathSync(temp), 'npm-candidate');
	const { path } = npmHandoff(directory, version, target.integrity);
	if (action === 'report') return report(target);
	if (action !== 'authorize') throw new Error('Invalid npm workflow step.');
	eligible(target.tag, target.mode, await registryMetadata());
	appendFileSync(output, `tarball=${path}\nmode=${target.mode}\n`);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		const message =
			error instanceof Error && error.constructor === Error && !('code' in error)
				? error.message
				: 'Could not verify npm publication. Check release and registry availability.';
		process.stderr.write(`${message}\n`);
		process.exitCode = 1;
	});
}
