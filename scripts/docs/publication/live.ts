import { setTimeout as delay } from 'node:timers/promises';
import { MAX_FILE_BYTES } from '../snapshots/files.ts';
import { MAX_METADATA_BYTES, sha256 } from '../snapshots/manifest.ts';
import { documentationUrl } from '../snapshots/provenance.ts';
import { siteBase } from '../snapshots/versions.ts';
import { boundedBody } from './github.ts';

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
	const targets = [
		{ url: new URL('versions.json', root), digest: env.INDEX_SHA, limit: MAX_METADATA_BYTES },
		{ url: root, digest: env.ROOT_SHA, limit: MAX_FILE_BYTES },
		{ url: release, digest: env.RELEASE_SHA, limit: MAX_FILE_BYTES },
	];
	for (const { url, digest, limit } of targets) {
		if (!digest || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Missing deployment digest.');
		url.searchParams.set('check', digest);
		const response = await request(url, {
			redirect: 'error',
			cache: 'no-store',
			signal: AbortSignal.timeout(10_000),
		});
		if (sha256(await boundedBody(response, limit)) !== digest) {
			throw new Error('Live site does not match the verified deployment.');
		}
	}
}

if (import.meta.main) {
	// A successful deployment can briefly return the old index while caches converge.
	for (let attempt = 1; attempt <= 6; attempt++) {
		try {
			await verifyLive(process.env);
			break;
		} catch {
			if (attempt === 6) throw new Error('Could not verify live index and release pages.');
			await delay(10_000);
		}
	}
}
