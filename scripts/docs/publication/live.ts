import { setTimeout as delay } from 'node:timers/promises';
import { MAX_FILE_BYTES } from '../snapshots/files.ts';
import { MAX_METADATA_BYTES, sha256 } from '../snapshots/manifest.ts';
import { documentationUrl } from '../snapshots/provenance.ts';
import { siteBase } from '../snapshots/versions.ts';
import { boundedBody } from './github.ts';
import { siteReader } from './history.ts';

const DEVELOPER_ROUTES = [
	'docs/decisions/',
	'docs/plans/',
	'docs/guides/github-pages/',
	'docs/guides/cloudflare/',
];

/** Reject a dispatch for a different mount before staging any publication. */
export function deploymentUrls(raw: string, tag: string, base: string) {
	const release = documentationUrl(raw, tag);
	const root = new URL('../', release);
	if (siteBase(root.pathname) !== base) throw new Error('Incorrect live base.');
	return { root, release };
}

/** Check the configured public URL, including the alias and the exact release mount. */
export async function verifyLive(env: NodeJS.ProcessEnv, request = fetch): Promise<void> {
	const { release, root } = deploymentUrls(
		env.DOCS_URL ?? '',
		env.DOCS_TAG ?? '',
		env.ASTRO_BASE ?? '',
	);
	const read = siteReader(root, request);
	const targets = [
		{ url: new URL('versions.json', root), digest: env.INDEX_SHA, limit: MAX_METADATA_BYTES },
		{ url: root, digest: env.ROOT_SHA, limit: MAX_FILE_BYTES },
		{ url: new URL('docs/', root), digest: env.LIBRARY_SHA, limit: MAX_FILE_BYTES },
		{ url: release, digest: env.RELEASE_SHA, limit: MAX_FILE_BYTES },
	];
	for (const { url, digest, limit } of targets) {
		if (!digest || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Missing deployment digest.');
		url.searchParams.set('check', digest);
		const response = await read(url.href);
		if (sha256(await boundedBody(response, limit)) !== digest) {
			throw new Error('Live site does not match the verified deployment.');
		}
	}
	await Promise.all(
		DEVELOPER_ROUTES.map(async (path) => {
			const response = await read(path);
			await response.body?.cancel();
			if (response.status !== 404) throw new Error(`Expected HTTP 404 at ${path}.`);
		}),
	);
}

if (import.meta.main) {
	// A successful deployment can briefly return the old index while caches converge.
	for (let attempt = 1; attempt <= 6; attempt++) {
		try {
			await verifyLive(process.env);
			break;
		} catch {
			if (attempt === 6) throw new Error('Could not verify live documentation and routing.');
			await delay(10_000);
		}
	}
}
