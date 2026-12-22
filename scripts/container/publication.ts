import { appendFileSync } from 'node:fs';
import manifest from '../../package.json' with { type: 'json' };
import { githubReader, publishedRelease, resolveRelease } from '../docs/publication/github.ts';
import { isRecord } from '../docs/snapshots/manifest.ts';
import { documentationBase } from '../docs/snapshots/provenance.ts';
import { isReleaseTag, newestFirst } from '../docs/snapshots/versions.ts';
import { dryRunTarget } from '../release/dry-run-candidate.ts';

type Reader = ReturnType<typeof githubReader>;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const COMMIT = /^[a-f0-9]{40}$/;

/** A tagless run is only a checkout smoke test, never a publication target. */
export function dockerRequest(env: NodeJS.ProcessEnv) {
	const { GITHUB_REF: ref, DRY_RUN: dry, RELEASE_TAG: tag = '', EXPECTED_COMMIT: expected } = env;
	if (dry !== 'true' && dry !== 'false') throw new Error('Expected an explicit dry-run flag.');
	const publish = dry === 'false';
	if (!ref?.startsWith('refs/heads/') || (publish && ref !== 'refs/heads/main')) {
		throw new Error('Run on a branch; publishing requires main.');
	}
	if (publish && env.GITHUB_RUN_ATTEMPT !== '1') {
		throw new Error('Start a fresh Docker dispatch to recalculate rolling tags.');
	}
	if ((publish || expected || tag) && !isReleaseTag(tag)) {
		throw new Error('Select an existing stable release tag (vX.Y.Z).');
	}
	if (expected && !COMMIT.test(expected)) throw new Error('Invalid release commit.');
	return { tag, publish, expected };
}

/** Do not rely on API ordering or GitHub's manually selectable "latest" release. */
async function releaseTags(get: Reader, version: string, commit: string): Promise<string[]> {
	const tags: string[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const bytes = await get(`tags?per_page=${PAGE_SIZE}&page=${page}`);
		const items: unknown = JSON.parse(bytes.toString('utf8'));
		if (!Array.isArray(items) || items.length > PAGE_SIZE) throw new Error('Invalid tag list.');
		for (const item of items) {
			if (!isRecord(item) || typeof item.name !== 'string') throw new Error('Invalid tag.');
			if (!isReleaseTag(item.name)) continue;
			if (item.name === version && (!isRecord(item.commit) || item.commit.sha !== commit)) {
				throw new Error('Release tag moved.');
			}
			tags.push(item.name);
		}
		if (items.length < PAGE_SIZE) {
			if (!tags.includes(version)) throw new Error('Release tag missing from inventory.');
			return tags;
		}
	}
	throw new Error('Cannot determine rolling image tags within the tag inventory limit.');
}

function imageTags(tag: string, commit: string, tags: string[]) {
	const version = tag.slice(1);
	const minor = version.slice(0, version.lastIndexOf('.'));
	const newer = tags.filter((other) => newestFirst(other, tag) < 0);
	const result = [version, `sha-${commit}`];
	if (!newer.some((other) => other.startsWith(`v${minor}.`))) result.push(minor);
	if (!newer.length) result.push('latest');
	return result;
}

/** Resolve the tested release independently of the dispatch SHA, including on manual retries. */
export async function dockerPlan(env: NodeJS.ProcessEnv, get: Reader) {
	const { tag, publish, expected } = dockerRequest(env);
	if (env.CANDIDATE_DIGEST) {
		const target = dryRunTarget(env);
		if (expected !== target.commit || !/^[a-f0-9]{64}$/.test(env.CANDIDATE_DIGEST)) {
			throw new Error('Invalid Docker dry-run candidate.');
		}
		return { publish: false, ...target, tags: [] };
	}
	if (!tag) {
		const commit = env.GITHUB_SHA ?? '';
		if (!COMMIT.test(commit)) throw new Error('Missing dispatch SHA.');
		if (manifest.version !== '0.0.0' && !isReleaseTag(`v${manifest.version}`)) {
			throw new Error('Invalid branch package version.');
		}
		return { publish: false, commit, version: manifest.version, tags: [] };
	}
	const base = documentationBase(env.DOCS_URL ?? '');
	const { commit } = await resolveRelease(get, tag, base);
	if (expected && expected !== commit) throw new Error('Release commit mismatch.');
	await publishedRelease(get, tag);
	const tags = imageTags(tag, commit, await releaseTags(get, tag, commit));
	return { publish, commit, version: tag.slice(1), tags };
}

async function main() {
	const { GITHUB_REPOSITORY: repo, GH_TOKEN: token, GITHUB_OUTPUT: output } = process.env;
	if (!repo || !token || !output) throw new Error('Expected GitHub Actions context.');
	const plan = await dockerPlan(process.env, githubReader(repo, token));
	const image = `ghcr.io/${repo.toLowerCase()}`;
	const tags = plan.tags.map((tag) => `${image}:${tag}`).join(',');
	appendFileSync(output, `publish=${plan.publish}\ncommit=${plan.commit}\n`);
	appendFileSync(output, `version=${plan.version}\ntags=${tags}\n`);
	process.stdout.write(
		`Building ${plan.commit}; publish=${plan.publish}; tags=${tags || 'none'}\n`,
	);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		// Keep network errors and malformed API response bodies out of Actions logs.
		const message =
			error instanceof Error && error.constructor === Error && !('code' in error)
				? error.message
				: 'Could not verify the Docker publication inputs.';
		process.stderr.write(`${message}\n`);
		process.exitCode = 1;
	});
}
