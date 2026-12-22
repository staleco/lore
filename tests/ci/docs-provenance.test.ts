import { expect, it, vi } from 'vitest';
import {
	downloadRelease,
	githubReader,
	resolveRelease,
} from '../../scripts/docs/publication/github.ts';
import { MAX_METADATA_BYTES, sha256 } from '../../scripts/docs/snapshots/manifest.ts';
import { annotation, releaseAsset } from '../../scripts/docs/snapshots/provenance.ts';

const version = 'v0.2.0';
const commit = 'a'.repeat(40);
const base = '/lore';
const bytes = Buffer.from('synthetic release archive');
const proof = { version, commit, base, sha256: 'b'.repeat(64), archive: sha256(bytes) };
const tag = {
	tag: version,
	sha: 'c'.repeat(40),
	object: { type: 'commit', sha: commit },
	message: `${annotation(proof)}\n`,
};
const ref = { ref: `refs/tags/${version}`, object: { type: 'tag', sha: tag.sha } };
const manifest = { version: '0.2.0', private: true };
const asset = { name: releaseAsset(version), id: 12, state: 'uploaded', size: bytes.length };
const release = { tag_name: version, draft: false, prerelease: false, assets: [asset] };

function reader(overrides: Record<string, unknown> = {}) {
	const records: Record<string, unknown> = {
		[`git/ref/tags/${version}`]: ref,
		[`git/tags/${tag.sha}`]: tag,
		[`contents/package.json?ref=${commit}`]: manifest,
		[`contents/site/package.json?ref=${commit}`]: manifest,
		[`releases/tags/${version}`]: release,
		...overrides,
	};
	return async (path: string) => {
		if (path === 'releases/assets/12') return bytes;
		if (!(path in records)) throw new Error('Unexpected request.');
		return Buffer.from(JSON.stringify(records[path]));
	};
}

it('verifies the annotated tag, both pinned manifests and the exact uploaded bytes', async () => {
	expect(await resolveRelease(reader(), version, base)).toEqual(proof);
	expect(await downloadRelease(reader(), version, proof.archive)).toEqual(bytes);
	await expect(downloadRelease(reader(), version, '0'.repeat(64))).rejects.toThrow('tested asset');
});

it('rejects a tag targeting another commit even if both manifests match', async () => {
	const other = 'd'.repeat(40);
	const get = reader({
		[`git/tags/${tag.sha}`]: { ...tag, object: { type: 'commit', sha: other } },
		[`contents/package.json?ref=${other}`]: manifest,
		[`contents/site/package.json?ref=${other}`]: manifest,
	});
	await expect(resolveRelease(get, version, base)).rejects.toThrow('tested commit');
});

it('rejects unpinned tags, mismatched packages and untrusted versions', async () => {
	for (const override of [
		{ [`git/ref/tags/${version}`]: { ...ref, object: tag.object } },
		{ [`git/tags/${tag.sha}`]: { ...tag, message: 'Release v0.2.0' } },
		{ [`contents/site/package.json?ref=${commit}`]: { ...manifest, version: '0.3.0' } },
		{ [`contents/package.json?ref=${commit}`]: { ...manifest, private: false } },
	]) {
		await expect(resolveRelease(reader(override), version, base)).rejects.toThrow();
	}
	const get = vi.fn(reader());
	await expect(resolveRelease(get, '../other', base)).rejects.toThrow();
	expect(get).not.toHaveBeenCalled();
});

it('refuses drafts, prereleases, missing assets and duplicate asset names', async () => {
	for (const change of [
		{ draft: true },
		{ prerelease: true },
		{ assets: [] },
		{ assets: [asset, asset] },
		{ assets: [{ ...asset, state: 'new' }] },
	]) {
		const get = reader({ [`releases/tags/${version}`]: { ...release, ...change } });
		await expect(downloadRelease(get, version, proof.archive)).rejects.toThrow();
	}
});

it('bounds metadata reads and never forwards a repository token to signed storage', async () => {
	const request = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.redirect('https://release-assets.githubusercontent.com/file'))
		.mockResolvedValueOnce(new Response(bytes))
		.mockResolvedValueOnce(new Response('x'.repeat(MAX_METADATA_BYTES + 1)))
		.mockResolvedValueOnce(Response.redirect('https://other.example.org/file'));
	const get = githubReader('example/docs', 'synthetic-token', request);
	expect(await get('releases/assets/12', true)).toEqual(bytes);
	expect(request.mock.calls[1]?.[1]?.headers).toBeUndefined();
	await expect(get('git/ref/tags/v0.2.0')).rejects.toThrow('too large');
	await expect(get('releases/assets/13', true)).rejects.toThrow('redirect');
});
