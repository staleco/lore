import { MAX_ARCHIVE } from '../snapshots/archive.ts';
import { isRecord, MAX_METADATA_BYTES, sha256 } from '../snapshots/manifest.ts';
import { checkPackage, releaseAsset, releaseProof } from '../snapshots/provenance.ts';
import { isReleaseTag } from '../snapshots/versions.ts';

export type Get = (path: string, binary?: boolean) => Promise<Buffer>;

/** Bound both API downloads and unauthenticated requests to the deployed site. */
export async function boundedBody(response: Response, limit: number): Promise<Buffer> {
	if (!response.ok || !response.body) throw new Error(`GitHub HTTP ${response.status}.`);
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const chunk = await reader.read();
		if (chunk.done) break;
		size += chunk.value.length;
		if (size > limit) {
			await reader.cancel();
			throw new Error('GitHub response too large.');
		}
		chunks.push(chunk.value);
	}
	return Buffer.concat(chunks, size);
}

/** Send credentials only to the repository API. Release assets may redirect to signed storage. */
export function githubReader(repository: string, token: string, request = fetch): Get {
	if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !token) throw new Error('Missing GitHub context.');
	return async (path, binary = false) => {
		const signal = AbortSignal.timeout(60_000);
		const accept = path.startsWith('contents/')
			? 'application/vnd.github.raw+json'
			: 'application/vnd.github+json';
		let response = await request(`https://api.github.com/repos/${repository}/${path}`, {
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: binary ? 'application/octet-stream' : accept,
			},
			redirect: 'manual',
			signal,
		});
		if (binary && response.status === 302) {
			await response.body?.cancel();
			const url = new URL(response.headers.get('location') ?? '');
			if (url.protocol !== 'https:' || !url.hostname.endsWith('.githubusercontent.com')) {
				throw new Error('Unexpected release asset redirect.');
			}
			response = await request(url, { redirect: 'error', signal });
		}
		return boundedBody(response, binary ? MAX_ARCHIVE : MAX_METADATA_BYTES);
	};
}

async function json(get: Get, path: string): Promise<unknown> {
	return JSON.parse((await get(path)).toString('utf8'));
}

/** Include tags even when an interrupted release has no downloadable asset yet. */
export async function stableTags(get: Get): Promise<Set<string>> {
	const refs = await json(get, 'git/matching-refs/tags/v');
	if (!Array.isArray(refs)) throw new Error('Invalid release tag inventory.');
	const tags = new Set<string>();
	for (const item of refs) {
		if (!isRecord(item) || typeof item.ref !== 'string' || !item.ref.startsWith('refs/tags/v')) {
			throw new Error('Invalid tag reference.');
		}
		const version = item.ref.slice('refs/tags/'.length);
		if (!isReleaseTag(version)) continue;
		if (tags.has(version)) throw new Error('Duplicate release tag.');
		tags.add(version);
	}
	return tags;
}

/** Resolve a protected tag without checking out or executing the tagged code. */
export async function resolveRelease(get: Get, version: string, base: string) {
	releaseAsset(version);
	const ref = await json(get, `git/ref/tags/${version}`);
	if (
		!isRecord(ref) ||
		ref.ref !== `refs/tags/${version}` ||
		!isRecord(ref.object) ||
		ref.object.type !== 'tag' ||
		typeof ref.object.sha !== 'string' ||
		!/^[a-f0-9]{40}$/.test(ref.object.sha)
	) {
		throw new Error('Expected a protected annotated release tag.');
	}
	const tag = await json(get, `git/tags/${ref.object.sha}`);
	if (!isRecord(tag) || tag.sha !== ref.object.sha) throw new Error('Unexpected tag object.');
	const proof = releaseProof(tag, version, base);
	for (const path of ['package.json', 'site/package.json']) {
		checkPackage(await json(get, `contents/${path}?ref=${proof.commit}`), version);
	}
	return proof;
}

/** Check publication status independently of which release artifact the caller needs. */
export async function publishedRelease(get: Get, version: string) {
	if (!isReleaseTag(version)) throw new Error('Expected a stable release tag.');
	const release = await json(get, `releases/tags/${version}`);
	if (
		!isRecord(release) ||
		release.tag_name !== version ||
		release.draft !== false ||
		release.prerelease !== false
	) {
		throw new Error('Expected a published stable release.');
	}
	return release;
}

export async function downloadRelease(get: Get, version: string, digest: string): Promise<Buffer> {
	const name = releaseAsset(version);
	const release = await publishedRelease(get, version);
	if (!Array.isArray(release.assets)) throw new Error('Missing release assets.');
	const assets = release.assets.filter((item: unknown) => isRecord(item) && item.name === name);
	const asset: unknown = assets[0];
	if (
		assets.length !== 1 ||
		!isRecord(asset) ||
		asset.state !== 'uploaded' ||
		typeof asset.id !== 'number' ||
		!Number.isSafeInteger(asset.id) ||
		asset.id < 1 ||
		typeof asset.size !== 'number' ||
		asset.size < 1 ||
		asset.size > MAX_ARCHIVE
	) {
		throw new Error('Missing or invalid release asset.');
	}
	const bytes = await get(`releases/assets/${asset.id}`, true);
	if (bytes.length !== asset.size || sha256(bytes) !== digest) {
		throw new Error('Release archive does not match the tested asset.');
	}
	return bytes;
}
