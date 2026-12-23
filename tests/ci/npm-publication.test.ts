import { expect, it } from 'vitest';
import { annotation } from '../../scripts/docs/snapshots/provenance.ts';
import { npmArtifact } from '../../scripts/release/npm-dry-run.ts';
import {
	eligible,
	npmRequest,
	registryMetadata,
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

it('selects the exact artifact exported for the release commit and confirmed mode', () => {
	for (const mode of ['bootstrap', 'publish']) {
		const requested = npmRequest({ ...env, PUBLISH_NPM: mode }, version);
		const release = { ...env, PUBLISH_NPM: mode, RELEASE_TAG: tag, TESTED_COMMIT: commit };
		expect(requested).toMatchObject({
			tag,
			commit,
			mode,
			run: '123',
			artifact: npmArtifact(release),
		});
	}
});

it('rejects independent branches, unprotected tags, unauthorized modes and stale dispatches', () => {
	for (const change of [
		{ PUBLISH_NPM: 'disabled' },
		{ PUBLISH_NPM: 'unknown' },
		{ NPM_INTEGRITY: '' },
		{ RELEASE_RUN: '123/other' },
		{ RELEASE_RUN: '' },
		{ GITHUB_EVENT_NAME: 'push' },
		{ GITHUB_REPOSITORY: 'fork/lore' },
		{ REPOSITORY_VISIBILITY: 'private' },
		{ GITHUB_RUN_ATTEMPT: '2' },
		{ GITHUB_REF: 'refs/heads/topic' },
		{ GITHUB_REF: 'refs/heads/main' },
		{ GITHUB_REF_PROTECTED: 'false' },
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

it('distinguishes public absence from failed or malformed registry responses', async () => {
	const missing = await registryMetadata(async () => new Response(null, { status: 404 }));
	expect(eligible(tag, 'disabled', missing)).toBe(false);
	expect(eligible(tag, 'bootstrap', missing)).toBe(false);
	expect(() => eligible(tag, 'publish', missing)).toThrow('registration');
	for (const status of [302, 403, 429, 500]) {
		await expect(registryMetadata(async () => new Response(null, { status }))).rejects.toThrow();
	}
	await expect(registryMetadata(async () => Response.json(null))).rejects.toThrow();
});

it('blocks repeat bootstrap and accepts a newer stable version without rolling latest back', () => {
	const previous = { name, versions: { '0.9.9': {} }, 'dist-tags': { latest: '0.9.9' } };
	const staged = { name, versions: { '0.0.0-stage': {} }, 'dist-tags': {} };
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
