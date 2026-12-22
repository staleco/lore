import { expect, it, vi } from 'vitest';
import { dockerPlan, dockerRequest } from '../../scripts/container/publication.ts';
import { annotation } from '../../scripts/docs/snapshots/provenance.ts';

const version = 'v0.9.10';
const commit = 'a'.repeat(40);
const env = {
	GITHUB_REF: 'refs/heads/main',
	GITHUB_SHA: 'b'.repeat(40),
	GITHUB_RUN_ATTEMPT: '1',
	DOCS_URL: 'https://example.test/lore/',
	DRY_RUN: 'false',
	RELEASE_TAG: version,
};
const tag = {
	tag: version,
	sha: 'c'.repeat(40),
	object: { type: 'commit', sha: commit },
	message: annotation({
		version,
		commit,
		base: '/lore',
		archive: 'd'.repeat(64),
		sha256: 'e'.repeat(64),
	}),
};
const release = { tag_name: version, draft: false, prerelease: false };
const manifest = { version: '0.9.10', private: true };
const current = { name: version, commit: { sha: commit } };
const firstPage = 'tags?per_page=100&page=1';

function reader(overrides: Record<string, unknown> = {}) {
	const records: Record<string, unknown> = {
		[`git/ref/tags/${version}`]: {
			ref: `refs/tags/${version}`,
			object: { type: 'tag', sha: tag.sha },
		},
		[`git/tags/${tag.sha}`]: tag,
		[`contents/package.json?ref=${commit}`]: manifest,
		[`contents/site/package.json?ref=${commit}`]: manifest,
		[`releases/tags/${version}`]: release,
		[firstPage]: [current],
		...overrides,
	};
	return async (path: string) => {
		if (!(path in records)) throw new Error(`Unexpected request: ${path}`);
		return Buffer.from(JSON.stringify(records[path]));
	};
}

it('smokes a branch without a release or registry target only on an explicit dry run', async () => {
	const get = vi.fn(reader());
	const branch = { ...env, DRY_RUN: 'true', GITHUB_REF: 'refs/heads/feature', RELEASE_TAG: '' };
	const plan = await dockerPlan(branch, get);
	expect(plan).toMatchObject({ publish: false, commit: env.GITHUB_SHA, tags: [] });
	expect(get).not.toHaveBeenCalled();
});

it('builds an unpublished candidate at the dispatch SHA without resolving a tag or GHCR target', async () => {
	const candidate = {
		...env,
		GITHUB_REF: 'refs/heads/topic',
		DRY_RUN: 'true',
		EXPECTED_COMMIT: env.GITHUB_SHA,
		CANDIDATE_DIGEST: 'c'.repeat(64),
	};
	const get = vi.fn(reader());
	expect(await dockerPlan(candidate, get)).toEqual({
		commit: env.GITHUB_SHA,
		version: '0.9.10',
		publish: false,
		tags: [],
	});
	for (const change of [
		{ DRY_RUN: 'false', GITHUB_REF: 'refs/heads/main' },
		{ EXPECTED_COMMIT: commit },
		{ EXPECTED_COMMIT: '' },
		{ RELEASE_TAG: '' },
		{ CANDIDATE_DIGEST: 'missing' },
	]) {
		await expect(dockerPlan({ ...candidate, ...change }, get)).rejects.toThrow();
	}
	expect(get).not.toHaveBeenCalled();
});

it('rejects ambiguous or unauthorized publication requests', () => {
	for (const change of [
		{ DRY_RUN: '' },
		{ GITHUB_REF: 'refs/heads/feature' },
		{ GITHUB_RUN_ATTEMPT: '2' },
		{ EXPECTED_COMMIT: 'missing' },
		...['', 'latest', 'v0.0.0', 'v0.9.10-rc.1', '0.9.10', 'v1.2.3\nlatest'].map((RELEASE_TAG) => ({
			RELEASE_TAG,
		})),
	]) {
		expect(() => dockerRequest({ ...env, ...change })).toThrow();
	}
});

it('pins automatic and manual builds to the tested release rather than the dispatch SHA', async () => {
	const get = reader({ [firstPage]: [{ name: 'v0.9.9' }, current, { name: 'v1.0.0-rc.1' }] });
	const plan = await dockerPlan({ ...env, EXPECTED_COMMIT: commit }, get);
	expect(plan).toEqual({
		commit,
		publish: true,
		version: '0.9.10',
		tags: ['0.9.10', `sha-${commit}`, '0.9', 'latest'],
	});
	expect(await dockerPlan(env, get)).toEqual(plan);
	expect(await dockerPlan({ ...env, DRY_RUN: 'true' }, get)).toEqual({ ...plan, publish: false });
	await expect(dockerPlan({ ...env, EXPECTED_COMMIT: env.GITHUB_SHA }, get)).rejects.toThrow(
		'commit mismatch',
	);
});

it('protects latest and the minor alias independently, including newer patches on later pages', async () => {
	const newerMinor = reader({ [firstPage]: [current, { name: 'v0.10.0' }] });
	expect((await dockerPlan(env, newerMinor)).tags).toEqual(['0.9.10', `sha-${commit}`, '0.9']);
	const newerPatch = reader({
		[firstPage]: [current, ...Array.from({ length: 99 }, (_, i) => ({ name: `other-${i}` }))],
		'tags?per_page=100&page=2': [{ name: 'v0.9.11' }],
	});
	expect((await dockerPlan(env, newerPatch)).tags).toEqual(['0.9.10', `sha-${commit}`]);
});

it('fails closed for invalid release evidence and missing or moved tags', async () => {
	for (const change of [
		{ [`releases/tags/${version}`]: { ...release, draft: true } },
		{ [`releases/tags/${version}`]: { ...release, prerelease: true } },
		{ [`contents/package.json?ref=${commit}`]: { ...manifest, version: '0.9.9' } },
		{ [firstPage]: [] },
		{ [firstPage]: [{ name: version, commit: { sha: env.GITHUB_SHA } }] },
	]) {
		await expect(dockerPlan(env, reader(change))).rejects.toThrow();
	}
});
