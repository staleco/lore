import { appendFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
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
import { npmHandoff, npmSummary, type NpmTarget } from './npm-dry-run.ts';
import { packageManifest } from './npmPackage.ts';

const REGISTRY = 'https://registry.npmjs.org/@staleco%2flore';
const MAX_REGISTRY_BYTES = 4 * 1024 * 1024;
const PLACEHOLDER = '0.0.0-stage';
const { name, version } = packageManifest();

/** GitHub signs the dispatch SHA, so checking out a different tag would misstate provenance. */
export function npmRequest(env: NodeJS.ProcessEnv, localVersion = version): NpmTarget {
	const { GITHUB_REF: ref, GITHUB_SHA: commit, RELEASE_TAG: tag = '', DRY_RUN: dry } = env;
	if (
		env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
		!commit ||
		!/^[a-f0-9]{40}$/.test(commit) ||
		(dry !== 'true' && dry !== 'false')
	) {
		throw new Error('Expected a manual npm dispatch with an explicit dry-run flag.');
	}
	const publish = dry === 'false';
	if (!publish && !tag && ref?.startsWith('refs/heads/')) {
		return { tag, version: localVersion, commit, publish };
	}
	const protectedTag = ref === `refs/tags/${tag}` && env.GITHUB_REF_PROTECTED === 'true';
	if (
		env.GITHUB_REPOSITORY !== 'staleco/lore' ||
		env.REPOSITORY_VISIBILITY !== 'public' ||
		(ref !== 'refs/heads/main' && !protectedTag) ||
		!isReleaseTag(tag) ||
		tag !== `v${localVersion}`
	) {
		throw new Error(
			'Select the stable release on main or its protected tag in public staleco/lore.',
		);
	}
	if (
		publish &&
		(env.GITHUB_RUN_ATTEMPT !== '1' || !/^[a-f0-9]{16}$/.test(env.DRY_RUN_CODE ?? ''))
	) {
		throw new Error('Start a fresh npm dispatch with the tagged dry-run confirmation code.');
	}
	return { tag, version: localVersion, commit, publish };
}

export async function verifyRelease(target: NpmTarget, get: Get, docsUrl: string) {
	if (!target.tag) return;
	const base = documentationBase(docsUrl);
	const proof = await resolveRelease(get, target.tag, base);
	if (proof.commit !== target.commit) {
		throw new Error('Dispatch SHA differs from the release. Dispatch from the protected tag.');
	}
	await publishedRelease(get, target.tag);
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

export function eligible(target: NpmTarget, metadata: unknown) {
	if (metadata === undefined) {
		if (target.publish) throw new Error('Complete npm package registration before publishing.');
		return false;
	}
	const { versions, latest } = inventory(metadata);
	const keys = Object.keys(versions);
	if (!keys.length || (latest === undefined && keys.some((key) => key !== PLACEHOLDER))) {
		throw new Error('Cannot establish the current npm version.');
	}
	if (latest !== undefined && (typeof latest !== 'string' || !Object.hasOwn(versions, latest))) {
		throw new Error('Invalid npm latest tag.');
	}
	for (const key of keys) {
		if (key === PLACEHOLDER) continue;
		if (key === target.version) throw new Error('This npm version already exists.');
		if (!isReleaseTag(`v${key}`) || newestFirst(`v${key}`, target.tag) < 0) {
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

function report(target: NpmTarget, integrity: string, registered: boolean) {
	const file = process.env.GITHUB_STEP_SUMMARY;
	if (!file) throw new Error('Missing npm job summary.');
	const { summary, code } = npmSummary(target, integrity, registered);
	appendFileSync(file, summary);
	if (code) {
		process.stdout.write(`dry_run_code=${code}\n`);
		process.stdout.write(`::notice title=npm dry-run confirmation code::${target.tag}: ${code}\n`);
	}
}

async function main() {
	const env = process.env;
	const target = npmRequest(env);
	const action = process.argv[2];
	if (action === 'plan') return;
	const { RUNNER_TEMP: temp, GH_TOKEN: token, GITHUB_OUTPUT: output } = env;
	if (!temp || !output || (action === 'report' && !env.CANDIDATE_PATH)) {
		throw new Error('Missing npm runner context.');
	}
	const handoff = join(realpathSync(temp), 'npm-candidate');
	const directory = action === 'report' ? dirname(env.CANDIDATE_PATH ?? '') : handoff;
	const { path, integrity } = npmHandoff(directory, target, env);
	if (action === 'published' && target.publish) {
		await confirmPublication(integrity);
		return report(target, integrity, true);
	}
	if (action !== 'report' && !(action === 'authorize' && target.publish)) {
		throw new Error('Invalid npm workflow step.');
	}
	const get = githubReader(env.GITHUB_REPOSITORY ?? '', token ?? '');
	await verifyRelease(target, get, env.DOCS_URL ?? '');
	const registered = target.tag ? eligible(target, await registryMetadata()) : false;
	if (!target.publish) return report(target, integrity, registered);
	if (action === 'authorize') appendFileSync(output, `tarball=${path}\n`);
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
