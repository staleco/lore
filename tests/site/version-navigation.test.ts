import { describe, expect, it, vi } from 'vitest';
import {
	loadNavigation,
	switchDestination,
	type VersionNavigation,
} from '../../site/src/lib/version-navigation.ts';

const latest = 'v0.10.0';
const older = 'v0.9.0';
const versions = [latest, older, 'next'];

function catalog(base = '/lore') {
	return {
		schema: 1,
		base,
		latest,
		versions: versions.map((version) => ({
			version,
			commit: 'a'.repeat(40),
			sha256: 'b'.repeat(64),
		})),
	};
}

describe('documentation version index', () => {
	it.each([
		['/', '/v0.9.0', older, '/versions.json'],
		['/lore', '/lore/next', 'next', '/lore/versions.json'],
	])('loads the shared index under %s', async (base, mount, current, url) => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(catalog(base)));
		expect(await loadNavigation(mount, current, fetcher)).toEqual({
			base,
			current,
			latest,
			versions,
		});
		expect(fetcher).toHaveBeenCalledWith(url, expect.objectContaining({ mode: 'same-origin' }));
	});

	it('does not probe a standalone build or a mismatched mount', async () => {
		const fetcher = vi.fn<typeof fetch>();
		expect(await loadNavigation('/lore', undefined, fetcher)).toBeNull();
		expect(await loadNavigation('/lore/next', older, fetcher)).toBeNull();
		expect(await loadNavigation('//other/next', 'next', fetcher)).toBeNull();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('ignores unreadable, oversized or malformed responses', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(Response.json(catalog(), { status: 404 }))
			.mockResolvedValueOnce(new Response('<!doctype html>'))
			.mockResolvedValueOnce(new Response(`${' '.repeat(65536)}${JSON.stringify(catalog())}`));
		for (let i = 0; i < 4; i++) {
			expect(await loadNavigation('/lore/next', 'next', fetcher)).toBeNull();
		}
	});

	it('rejects inconsistent indexes, missing builds, duplicate or unsafe destinations', async () => {
		const index = catalog();
		const [first, second, preview] = index.versions;
		for (const change of [
			{ schema: 2 },
			{ base: '/' },
			{ latest: 'next' },
			{ latest: older },
			{ versions: [first, second] },
			{ versions: [first, first, preview] },
			{ versions: [first, preview, second] },
			{ versions: [first, { ...second, version: '../escape' }, preview] },
			{ versions: [first, { ...second, sha256: 'missing' }, preview] },
		]) {
			const fetcher = vi
				.fn<typeof fetch>()
				.mockResolvedValue(Response.json({ ...index, ...change }));
			expect(await loadNavigation('/lore/next', 'next', fetcher)).toBeNull();
		}
	});
});

describe('switching documentation versions', () => {
	const nav: VersionNavigation = { base: '/lore', current: latest, latest, versions };
	const page = { pathname: '/lore/docs/reference/cli/', hash: '#commands' };

	it.each([
		{ ...nav, pathname: page.pathname, target: older, url: '/lore/v0.9.0/docs/reference/cli/' },
		{ ...nav, current: older, pathname: '/lore/cli/', target: latest, url: '/lore/v0.10.0/cli/' },
		{
			...nav,
			current: older,
			pathname: '/lore/v0.9.0/cli/',
			target: latest,
			url: '/lore/v0.10.0/cli/',
		},
		{
			...nav,
			base: '/',
			current: 'next',
			pathname: '/next/docs/index.html',
			target: older,
			url: '/v0.9.0/docs/',
		},
		{ ...nav, base: '/', pathname: '/v0.10.0/clients/', target: 'next', url: '/next/clients/' },
	])('keeps the page and anchor from $pathname to $target', async (source) => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
		const { target, pathname, url } = source;
		const result = await switchDestination(source, target, { ...page, pathname }, fetcher);
		expect(result).toBe(`${url}#commands`);
		expect(fetcher).toHaveBeenCalledWith(url, expect.objectContaining({ method: 'HEAD' }));
	});

	it('keeps a homepage fragment without probing the known index', async () => {
		const fetcher = vi.fn<typeof fetch>();
		for (const pathname of ['/lore/', `/lore/${latest}/index.html`]) {
			const home = { pathname, hash: '#intro' };
			const destination = await switchDestination(nav, older, home, fetcher);
			expect(destination).toBe('/lore/v0.9.0/#intro');
		}
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('opens the chosen index when a page did not exist in that release', async () => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
		expect(await switchDestination(nav, older, page, fetcher)).toBe('/lore/v0.9.0/');
	});

	it('stays put on a transient failure or an unknown release', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockRejectedValueOnce(new Error('timeout'));
		expect(await switchDestination(nav, 'v9.9.9', page, fetcher)).toBeNull();
		expect(await switchDestination(nav, latest, page, fetcher)).toBeNull();
		expect(fetcher).not.toHaveBeenCalled();
		expect(await switchDestination(nav, older, page, fetcher)).toBeNull();
		expect(await switchDestination(nav, older, page, fetcher)).toBeNull();
	});

	it('never carries traversal, encoded separators or another mount into a request', async () => {
		const fetcher = vi.fn<typeof fetch>();
		const paths = ['/lore/../private/', '/lore/%2Fother/', '/lore-2/cli/', '/lore/next/'];
		for (const pathname of paths) {
			const destination = await switchDestination(nav, older, { ...page, pathname }, fetcher);
			expect(destination).toBe('/lore/v0.9.0/');
		}
		expect(fetcher).not.toHaveBeenCalled();
	});
});
