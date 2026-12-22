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
	LIBRARY_SHA: digest('library'),
	RELEASE_SHA: digest('release'),
};

function site(base: string, stale?: string): typeof fetch {
	const pages = new Map([
		[`${base}versions.json`, 'index'],
		[base, 'latest'],
		[`${base}docs/`, 'library'],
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

it('checks the library once and reads history and releases from the site root', async () => {
	const read = site('/');
	const paths: string[] = [];
	await verifyLive(
		{ ...env, DOCS_URL: 'https://lore.staleco.com/docs', ASTRO_BASE: '/' },
		async (url, init) => {
			const { origin, pathname } = new URL(String(url));
			expect(origin).toBe('https://lore.staleco.com');
			paths.push(pathname);
			return read(url, init);
		},
	);
	expect(paths.filter((path) => path === '/docs/')).toHaveLength(1);
	expect(paths).toEqual(expect.arrayContaining(['/', '/versions.json', '/v1.2.3/']));
	expect(paths.some((path) => path.startsWith('/docs/docs/'))).toBe(false);
});

it.each(['/lore/', '/lore/docs/', '/lore/v1.2.3/', '/lore/versions.json'])(
	'rejects stale content at %s even when the server returns success',
	async (path) => {
		await expect(verifyLive(env, site('/lore/', path))).rejects.toThrow('Live site');
	},
);

it.each([200, 302, 403, 503])('rejects HTTP %i on developer routes', async (status) => {
	const read = site('/');
	const fetchSite: typeof fetch = async (url, init) => {
		expect(init?.redirect).toBe('error');
		if (new URL(String(url)).pathname === '/docs/guides/cloudflare/') {
			return new Response(null, { status });
		}
		return read(url, init);
	};
	await expect(
		verifyLive({ ...env, DOCS_URL: 'https://example.test/docs', ASTRO_BASE: '/' }, fetchSite),
	).rejects.toThrow('Expected HTTP 404');
});
