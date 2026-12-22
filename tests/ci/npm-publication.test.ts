import { expect, it, vi } from 'vitest';
import { annotation } from '../../scripts/docs/snapshots/provenance.ts';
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
	GITHUB_REF: 'refs/heads/main',
	GITHUB_SHA: commit,
	GITHUB_RUN_ATTEMPT: '1',
	DRY_RUN: 'false',
	DRY_RUN_CODE: '0123456789abcdef',
	RELEASE_TAG: tag,
};
const target = { tag, version, commit, publish: true };
const dry = { ...target, publish: false };
const docs = 'https://example.test/lore/';
const name = '@staleco/lore';

it('allows a tagless branch check before the first release without requesting release evidence', async () => {
	const branch = {
		...env,
		DRY_RUN: 'true',
		RELEASE_TAG: '',
		GITHUB_REF: 'refs/heads/topic',
		DRY_RUN_CODE: '',
	};
	const get = vi.fn();
	const plan = npmRequest(branch, '0.0.0');
	expect(plan).toEqual({ tag: '', version: '0.0.0', commit, publish: false });
	await verifyRelease(plan, get, docs);
	expect(get).not.toHaveBeenCalled();
	expect(() => npmRequest({ ...branch, DRY_RUN: 'false' }, '0.0.0')).toThrow();
});

it('accepts main or the matching protected tag and rejects unauthorized or stale dispatches', () => {
	expect(npmRequest(env, version)).toEqual(target);
	const byTag = { GITHUB_REF: `refs/tags/${tag}`, GITHUB_REF_PROTECTED: 'true' };
	expect(npmRequest({ ...env, ...byTag }, version)).toEqual(target);
	for (const change of [
		{ DRY_RUN: '' },
		{ DRY_RUN_CODE: '' },
		{ GITHUB_EVENT_NAME: 'push' },
		{ GITHUB_REPOSITORY: 'fork/lore' },
		{ REPOSITORY_VISIBILITY: 'private' },
		{ GITHUB_RUN_ATTEMPT: '2' },
		{ GITHUB_REF: 'refs/heads/topic' },
		{ ...byTag, GITHUB_REF_PROTECTED: 'false' },
		{ ...byTag, GITHUB_REF: 'refs/tags/v1.0.0' },
		{ GITHUB_SHA: 'short' },
		...['', 'v0.0.0', 'latest', 'v0.9.0', 'v0.10.0-rc.1'].map((RELEASE_TAG) => ({ RELEASE_TAG })),
	]) {
		expect(() => npmRequest({ ...env, ...change }, version)).toThrow();
	}
});

function releaseReader(overrides: Record<string, unknown> = {}) {
	const sha = 'b'.repeat(40);
	const proof = {
		commit,
		version: tag,
		base: '/lore',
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
		...overrides,
	};
	return async (path: string) => Buffer.from(JSON.stringify(records[path]));
}

it('requires matching provenance, workspace version and a published stable GitHub release', async () => {
	await verifyRelease(target, releaseReader(), docs);
	await expect(
		verifyRelease({ ...dry, commit: 'e'.repeat(40) }, releaseReader(), docs),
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

it('distinguishes public absence from failed or malformed registry responses', async () => {
	const missing = await registryMetadata(async () => new Response(null, { status: 404 }));
	expect(eligible(dry, missing)).toBe(false);
	expect(() => eligible(target, missing)).toThrow();
	for (const status of [302, 403, 429, 500]) {
		await expect(registryMetadata(async () => new Response(null, { status }))).rejects.toThrow();
	}
	await expect(registryMetadata(async () => Response.json(null))).rejects.toThrow();
});

it('accepts a reserved namespace or a newer stable version without rolling latest back', () => {
	const previous = { name, versions: { '0.9.9': {} }, 'dist-tags': { latest: '0.9.9' } };
	expect(eligible(target, previous)).toBe(true);
	expect(eligible(target, { name, versions: { '0.0.0-stage': {} }, 'dist-tags': {} })).toBe(true);
	for (const change of [
		{ name: '@other/lore' },
		{ versions: {} },
		{ 'dist-tags': {} },
		{ 'dist-tags': { latest: '0.11.0' } },
		...['0.10.0', '0.11.0', '1.0.0', 'invalid'].map((key) => ({
			versions: { ...previous.versions, [key]: {} },
		})),
	]) {
		expect(() => eligible(target, { ...previous, ...change })).toThrow();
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
