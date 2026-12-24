import { expect, it } from 'vitest';
import { annotation } from '../../scripts/docs/snapshots/provenance.ts';
import { npmArtifact } from '../../scripts/release/npm-dry-run.ts';
import {
	eligible,
	npmRequest,
	registryMetadata,
	resolveNpmMode,
	verifyPublished,
	verifyRelease,
} from '../../scripts/release/npm-publication.ts';

const commit = 'a'.repeat(40);
const version = '0.10.0';
const tag = `v${version}`;
const env = {
	GITHUB_EVENT_NAME: 'workflow_dispatch',
	GITHUB_REPOSITORY: 'staleco/lore',
	REPOSITORY_VISIBILITY: 'public',
	GITHUB_REF: `refs/tags/${tag}`,
	GITHUB_REF_NAME: tag,
	GITHUB_REF_PROTECTED: 'true',
	GITHUB_SHA: commit,
	GITHUB_RUN_ATTEMPT: '1',
	PUBLISH_NPM: 'publish',
	NPM_INTEGRITY: `sha512-${Buffer.alloc(64).toString('base64')}`,
	RELEASE_RUN: '123',
};
const target = npmRequest(env, version);
const run = {
	id: 123,
	path: '.github/workflows/release.yml',
	event: 'workflow_dispatch',
	head_branch: 'main',
	head_sha: 'e'.repeat(40),
	run_attempt: 1,
	head_repository: { full_name: 'staleco/lore' },
};
const docs = 'https://example.test/docs';
const name = '@staleco/lore';
const previous = { name, versions: { '0.9.9': {} }, 'dist-tags': { latest: '0.9.9' } };
const staged = { name, versions: { '0.0.0-stage': {} }, 'dist-tags': {} };
const release = {
	GITHUB_REPOSITORY: env.GITHUB_REPOSITORY,
	REPOSITORY_VISIBILITY: env.REPOSITORY_VISIBILITY,
	RELEASE_TAG: tag,
	DRY_RUN: 'true',
	NPM_REQUESTED: 'true',
};
const missingPackage = async () => new Response(null, { status: 404 });
const publishedPackage = async () => Response.json(previous);

it('selects the exact artifact exported for the release commit and confirmed mode', () => {
	for (const mode of ['bootstrap', 'publish']) {
		const requested = npmRequest({ ...env, PUBLISH_NPM: mode }, version);
		const artifactEnv = { ...env, PUBLISH_NPM: mode, RELEASE_TAG: tag, TESTED_COMMIT: commit };
		expect(requested).toMatchObject({
			tag,
			commit,
			mode,
			run: '123',
			artifact: npmArtifact(artifactEnv),
		});
	}
});

it('distinguishes a branch retry from an unprotected tag and a repeated attempt', () => {
	const branch = {
		GITHUB_REF: 'refs/heads/main',
		GITHUB_REF_NAME: 'main',
		GITHUB_REF_PROTECTED: 'false',
	};
	expect(() => npmRequest({ ...env, ...branch }, version)).toThrow('branch');
	expect(() => npmRequest({ ...env, GITHUB_REF_PROTECTED: 'false' }, version)).toThrow('ruleset');
	expect(() => npmRequest({ ...env, GITHUB_RUN_ATTEMPT: '2' }, version)).toThrow('fresh');
});

it('rejects independent branches, mismatched tags and unauthorized dispatches', () => {
	for (const change of [
		{ PUBLISH_NPM: 'disabled' },
		{ PUBLISH_NPM: 'unknown' },
		{ NPM_INTEGRITY: '' },
		{ RELEASE_RUN: '123/other' },
		{ RELEASE_RUN: '' },
		{ GITHUB_EVENT_NAME: 'push' },
		{ GITHUB_REPOSITORY: 'fork/lore' },
		{ REPOSITORY_VISIBILITY: 'private' },
		{ GITHUB_REF: 'refs/heads/topic' },
		{ GITHUB_REF: 'refs/heads/main' },
		{ GITHUB_REF_PROTECTED: undefined },
		{ GITHUB_REF: 'refs/tags/v1.0.0' },
		{ GITHUB_SHA: 'short' },
		...['', 'v0.0.0', 'latest', 'v0.9.0', 'v0.10.0-rc.1'].map((ref) => ({
			GITHUB_REF_NAME: ref,
			GITHUB_REF: `refs/tags/${ref}`,
		})),
	]) {
		expect(() => npmRequest({ ...env, ...change }, version)).toThrow();
	}
});

function releaseReader(overrides: Record<string, unknown> = {}) {
	const sha = 'b'.repeat(40);
	const proof = {
		commit,
		version: tag,
		base: '/',
		archive: 'c'.repeat(64),
		sha256: 'd'.repeat(64),
	};
	const manifest = { version, private: true };
	const records: Record<string, unknown> = {
		[`git/ref/tags/${tag}`]: { ref: `refs/tags/${tag}`, object: { type: 'tag', sha } },
		[`git/tags/${sha}`]: {
			sha,
			tag,
			message: annotation(proof),
			object: { type: 'commit', sha: commit },
		},
		[`contents/package.json?ref=${commit}`]: manifest,
		[`contents/site/package.json?ref=${commit}`]: manifest,
		[`releases/tags/${tag}`]: { tag_name: tag, draft: false, prerelease: false },
		'actions/runs/123': run,
		[`git/commits/${commit}`]: { sha: commit, parents: [{ sha: run.head_sha }] },
		...overrides,
	};
	return async (path: string) => Buffer.from(JSON.stringify(records[path]));
}

it('requires matching provenance, workspace version and a published stable GitHub release', async () => {
	await verifyRelease(target, releaseReader(), docs);
	await expect(
		verifyRelease({ ...target, commit: 'e'.repeat(40) }, releaseReader(), docs),
	).rejects.toThrow('Dispatch SHA');
	for (const change of [
		{ [`git/ref/tags/${tag}`]: { object: { type: 'commit', sha: commit } } },
		{ [`contents/package.json?ref=${commit}`]: { private: true, version: '0.9.0' } },
		{ [`releases/tags/${tag}`]: { tag_name: tag, draft: true, prerelease: false } },
		{ [`releases/tags/${tag}`]: { tag_name: tag, draft: false, prerelease: true } },
	]) {
		await expect(verifyRelease(target, releaseReader(change), docs)).rejects.toThrow();
	}
});

it('rejects handoffs from other workflows, forks, reruns or unrelated commits', async () => {
	for (const change of [
		{ id: 456 },
		{ path: '.github/workflows/test.yml' },
		{ head_branch: 'topic' },
		{ head_sha: 'b'.repeat(40) },
		{ run_attempt: 2 },
		{ head_repository: { full_name: 'fork/lore' } },
		{ event: 'pull_request' },
	]) {
		const get = releaseReader({ 'actions/runs/123': { ...run, ...change } });
		await expect(verifyRelease(target, get, docs)).rejects.toThrow('original main');
	}
	const merge = { sha: commit, parents: [{ sha: run.head_sha }, { sha: 'd'.repeat(40) }] };
	const get = releaseReader({ [`git/commits/${commit}`]: merge });
	await expect(verifyRelease(target, get, docs)).rejects.toThrow('original main');
});

it.each(['true', 'false'])('resolves the registry method with dry_run=%s', async (dryRun) => {
	const input = { ...release, DRY_RUN: dryRun };
	expect(await resolveNpmMode(input, missingPackage, version)).toBe('bootstrap');
	expect(await resolveNpmMode(input, publishedPackage, version)).toBe('publish');
	await expect(resolveNpmMode(input, async () => Response.json(staged), version)).rejects.toThrow(
		'approval',
	);
});

it('checks registry eligibility on disabled dry runs but skips the live lookup', async () => {
	const input = { ...release, NPM_REQUESTED: 'false' };
	expect(await resolveNpmMode(input, missingPackage, version)).toBe('disabled');
	expect(await resolveNpmMode(input, publishedPackage, version)).toBe('disabled');
	const offline = async () => {
		throw new Error('Registry unavailable');
	};
	await expect(resolveNpmMode(input, offline, version)).rejects.toThrow('unavailable');
	expect(await resolveNpmMode({ ...input, DRY_RUN: 'false' }, offline, version)).toBe('disabled');
});

it('refuses invalid inputs or ineligible repositories before choosing a method', async () => {
	for (const change of [
		{ NPM_REQUESTED: 'bootstrap' },
		{ NPM_REQUESTED: 'publish' },
		{ NPM_REQUESTED: 'disabled' },
		{ NPM_REQUESTED: undefined },
		{ DRY_RUN: '' },
		{ RELEASE_TAG: 'v0.10.1' },
		{ REPOSITORY_VISIBILITY: 'private' },
		{ GITHUB_REPOSITORY: 'fork/lore' },
	]) {
		await expect(
			resolveNpmMode({ ...release, ...change }, missingPackage, version),
		).rejects.toThrow();
	}
});

it('never treats registry errors or malformed data as first-time registration', async () => {
	for (const status of [302, 401, 403, 429, 500]) {
		const request = async () => new Response(null, { status });
		await expect(resolveNpmMode(release, request, version)).rejects.toThrow();
	}
	for (const data of [
		null,
		{},
		{ ...previous, name: '@other/lore' },
		{ ...previous, versions: { '0.9.9': null } },
		{ ...previous, versions: { ...previous.versions, [version]: {} } },
	]) {
		await expect(
			resolveNpmMode(release, async () => Response.json(data), version),
		).rejects.toThrow();
	}
	const timeout = async () => {
		throw new Error('Request timed out');
	};
	await expect(resolveNpmMode(release, timeout, version)).rejects.toThrow('timed out');
});

it('blocks a confirmed publish if the registry no longer has the package', async () => {
	const missing = await registryMetadata(missingPackage);
	expect(eligible(tag, 'disabled', missing)).toBe(false);
	expect(eligible(tag, 'bootstrap', missing)).toBe(false);
	expect(() => eligible(tag, 'publish', missing)).toThrow('registration');
});

it('blocks repeat bootstrap and accepts a newer stable version without rolling latest back', () => {
	expect(eligible(tag, 'publish', previous)).toBe(true);
	expect(() => eligible(tag, 'bootstrap', previous)).toThrow('registered');
	expect(() => eligible(tag, 'bootstrap', staged)).toThrow('registered');
	expect(() => eligible(tag, 'publish', staged)).toThrow('approval');
	for (const change of [
		{ name: '@other/lore' },
		{ versions: {} },
		{ 'dist-tags': {} },
		{ 'dist-tags': { latest: '0.11.0' } },
		...['0.10.0', '0.11.0', '1.0.0', 'invalid'].map((key) => ({
			versions: { ...previous.versions, [key]: {} },
		})),
	]) {
		expect(() => eligible(tag, 'publish', { ...previous, ...change })).toThrow();
	}
});

it('checks the public version, integrity and latest independently', () => {
	const entry = { name, version, dist: { integrity: 'expected' } };
	const published = { name, versions: { [version]: entry }, 'dist-tags': { latest: version } };
	verifyPublished(published, version, 'expected');
	expect(() => verifyPublished(published, version, 'changed')).toThrow();
	for (const change of [
		{ 'dist-tags': { latest: '0.9.9' } },
		{ versions: { [version]: { ...entry, version: '0.9.9' } } },
		{ versions: { [version]: { ...entry, name: '@other/lore' } } },
	]) {
		expect(() => verifyPublished({ ...published, ...change }, version, 'expected')).toThrow();
	}
});
