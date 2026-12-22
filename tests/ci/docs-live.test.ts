import { expect, it } from 'vitest';
import { verifyLive } from '../../scripts/docs/publication/live.ts';
import { sha256 } from '../../scripts/docs/snapshots/manifest.ts';

const digest = (value: string) => sha256(Buffer.from(value));
const env = {
	DOCS_URL: 'https://example.test/lore/',
	ASTRO_BASE: '/lore',
	DOCS_TAG: 'v1.2.3',
	INDEX_SHA: digest('index'),
	ROOT_SHA: digest('latest'),
	RELEASE_SHA: digest('release'),
};

function site(base: string, stale?: string): typeof fetch {
	const pages = new Map([
		[`${base}versions.json`, 'index'],
		[base, 'latest'],
		[`${base}v1.2.3/`, 'release'],
	]);
	return async (input) => {
		const path = new URL(String(input)).pathname;
		return new Response(path === stale ? 'stale' : pages.get(path), {
			status: pages.has(path) ? 200 : 404,
		});
	};
}

it('verifies both supported deployment bases, including backfills with a newer root', async () => {
	await verifyLive(env, site('/lore/'));
	await verifyLive({ ...env, DOCS_URL: 'https://example.test/', ASTRO_BASE: '/' }, site('/'));
	await expect(verifyLive({ ...env, ASTRO_BASE: '/' }, site('/lore/'))).rejects.toThrow('base');
});

it.each(['/lore/', '/lore/v1.2.3/', '/lore/versions.json'])(
	'rejects stale content at %s even when the server returns success',
	async (path) => {
		await expect(verifyLive(env, site('/lore/', path))).rejects.toThrow('Live site');
	},
);
