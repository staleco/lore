import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { publicationRequest } from '../../scripts/docs/publication/plan.ts';
import { preflightRelease, preparePublication } from '../../scripts/docs/publication/prepare.ts';
import { packSnapshot } from '../../scripts/docs/snapshots/archive.ts';
import {
	MAX_METADATA_BYTES,
	metadataBytes,
	sha256,
} from '../../scripts/docs/snapshots/manifest.ts';
import { annotation, releaseAsset } from '../../scripts/docs/snapshots/provenance.ts';
import { buildSnapshot } from './docs-fixtures.ts';

const request = { tag: 'v0.3.0', base: '/lore', refresh: false, publish: true };
let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-publication-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function workdir() {
	return mkdtempSync(join(root, 'run-'));
}

function build(version: string, commit: string, base: string) {
	const { snapshot, directory } = buildSnapshot(root, { version, commit, base });
	return { snapshot, archive: packSnapshot(directory, snapshot.sha256) };
}

function repository() {
	const records = new Map<string, Buffer>();
	const refs: { ref: string }[] = [];
	const get = async (path: string) => {
		if (path === 'git/matching-refs/tags/v') return metadataBytes(refs);
		const data = records.get(path);
		if (!data) throw new Error(`Missing ${path}`);
		return data;
	};
	function publish({ snapshot, archive }: ReturnType<typeof build>) {
		const { version, commit } = snapshot;
		const ref = `refs/tags/${version}`;
		const id = refs.push({ ref });
		const sha = String(id).padStart(40, '0');
		const message = annotation({ ...snapshot, archive: sha256(archive) });
		const object = { type: 'commit', sha: commit };
		const asset = { name: releaseAsset(version), id, state: 'uploaded', size: archive.length };
		const release = { tag_name: version, draft: false, prerelease: false, assets: [asset] };
		const manifest = metadataBytes({ private: true, version: version.slice(1) });
		records.set(`git/ref/tags/${version}`, metadataBytes({ ref, object: { type: 'tag', sha } }));
		records.set(`git/tags/${sha}`, metadataBytes({ tag: version, sha, message, object }));
		records.set(`contents/package.json?ref=${commit}`, manifest);
		records.set(`contents/site/package.json?ref=${commit}`, manifest);
		records.set(`releases/tags/${version}`, metadataBytes(release));
		records.set(`releases/assets/${id}`, archive);
	}
	return { get, publish, records, refs };
}

function legacyHome(base: string) {
	const prefix = base === '/' ? '' : base;
	return `<title>Lore — Local-first developer knowledge platform</title>
		<a href="${prefix}/cli/">CLI</a><a href="${prefix}/docs/">Docs</a>
		<script src="${prefix}/site.js" defer></script>`;
}

function htmlResponse(html: string, status = 200) {
	return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function setup(base = '/lore', initialRoot?: () => Response) {
	const repo = repository();
	const older = build('v0.2.0', 'a'.repeat(40), base);
	const latest = build(request.tag, 'b'.repeat(40), base);
	const siteRoot = `https://docs.example.test${base === '/' ? '/' : '/lore/'}`;
	let live: string | undefined;
	const fetchSite: typeof fetch = async (input, init) => {
		expect(init?.headers).toBeUndefined();
		expect(init?.redirect).toBe('error');
		expect(String(input).startsWith(siteRoot)).toBe(true);
		const route = String(input).slice(siteRoot.length);
		if (!live && !route && initialRoot) return initialRoot();
		const file = join(live ?? root, route, !route || route.endsWith('/') ? 'index.html' : '');
		if (!live || !existsSync(file)) return new Response(null, { status: 404 });
		if (!route) return htmlResponse(readFileSync(file, 'utf8'));
		return new Response(readFileSync(file));
	};
	const smoke = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
	const run = (tag = request.tag) => ({
		get: repo.get,
		request: { ...request, tag, base },
		work: workdir(),
		fetchSite,
		docsUrl: base === '/' ? `${siteRoot}docs` : siteRoot,
		smoke,
	});
	function deploy(work: string) {
		live = join(work, 'pages');
		return live;
	}
	return { ...repo, older, latest, run, deploy, smoke };
}

it('allows live publication on a fresh main dispatch with explicit flags', () => {
	const env = {
		GITHUB_REF: 'refs/heads/main',
		DOCS_TAG: request.tag,
		ASTRO_BASE: '/',
		DOCS_URL: 'https://lore.staleco.com/docs',
		DRY_RUN: 'true',
		REFRESH_PREVIEW: 'false',
		GITHUB_RUN_ATTEMPT: '1',
	};
	expect(publicationRequest(env).publish).toBe(false);
	const live = { ...env, DRY_RUN: 'false' };
	expect(publicationRequest(live)).toEqual({ ...request, base: '/' });
	for (const change of [
		{ GITHUB_REF: 'refs/heads/topic' },
		{ DOCS_TAG: 'next' },
		{ DRY_RUN: '' },
		{ REFRESH_PREVIEW: '' },
		{ ASTRO_BASE: '/lore' },
		{ ASTRO_BASE: '/docs' },
		{ DOCS_URL: undefined },
		{ DOCS_URL: 'https://docs.example.test/docs' },
		{ DOCS_URL: 'https://lore.staleco.com/' },
		{ DOCS_URL: 'https://lore.staleco.com/docs/' },
		{ GITHUB_RUN_ATTEMPT: '2' },
		{ EXPECTED_INDEX: 'missing' },
		{ EXPECTED_INDEX: 'a'.repeat(64), REFRESH_PREVIEW: 'true' },
	]) {
		expect(() => publicationRequest({ ...live, ...change })).toThrow();
	}
});

it.each([
	{ base: '/', site: 'empty' },
	{ base: '/lore', site: 'empty' },
	{ base: '/', site: 'legacy' },
	{ base: '/lore', site: 'legacy' },
])('verifies and retries the first release on a $site site at $base', async ({ base, site }) => {
	const initialRoot = site === 'legacy' ? () => htmlResponse(legacyHome(base)) : undefined;
	const { latest, run, smoke, publish, deploy } = setup(base, initialRoot);
	const first = run();
	const index = await preflightRelease(first, { ...latest, previousRelease: 'v0.0.0' });
	expect(smoke).toHaveBeenCalledWith(join(first.work, 'pages'), base);
	expect(smoke).toHaveBeenCalledWith(
		join(first.work, 'pages', request.tag),
		`${base === '/' ? '' : base}/${request.tag}`,
	);
	publish(latest);
	const automatic = run();
	const expectedIndex = sha256(metadataBytes(index));
	const inputs = { ...automatic.request, expectedIndex };
	expect(await preparePublication({ ...automatic, request: inputs })).toEqual(index);
	expect(await preparePublication(run())).toEqual(index);
	deploy(automatic.work);
	expect(await preparePublication(run())).toEqual(index);
});

it('publishes and recovers v0.1.1 at the Worker root without a withdrawn snapshot', async () => {
	const { run, publish, deploy } = setup('/');
	const tag = 'v0.1.1';
	const release = build(tag, 'c'.repeat(40), '/');
	const index = await preflightRelease(run(tag), { ...release, previousRelease: 'v0.0.0' });
	expect(index.latest).toBe(tag);
	expect(index.versions.map(({ version }) => version)).toEqual([tag]);
	publish(release);
	const retry = run(tag);
	expect(await preparePublication(retry)).toEqual(index);
	deploy(retry.work);
	expect(await preparePublication(run(tag))).toEqual(index);
});

it('rejects an unrelated, mixed, oversized or inaccessible root when the index is missing', async () => {
	const home = legacyHome('/lore');
	const { latest, run } = setup();
	const candidate = { ...latest, previousRelease: 'v0.0.0' };
	for (const root of [
		htmlResponse(home.replace('Lore —', 'Example —')),
		htmlResponse(legacyHome('/')),
		htmlResponse(`${home}<details id="version-selector"></details>`),
		htmlResponse(`${home}<script src="/lore/v0.2.0/site.js"></script>`),
		htmlResponse(`${home}<a href="/lore/versions.json">Versions</a>`),
		htmlResponse(home.padEnd(MAX_METADATA_BYTES + 1)),
		new Response(home),
		htmlResponse(home, 403),
		htmlResponse(home, 503),
	]) {
		const fetchSite: typeof fetch = async (url) =>
			String(url).endsWith('versions.json') ? new Response(null, { status: 404 }) : root;
		await expect(preflightRelease({ ...run(), fetchSite }, candidate)).rejects.toThrow(
			/Missing versions.json|too large/,
		);
	}
});

it('never treats the legacy homepage as a substitute for prior release history', async () => {
	const { latest, older, run, publish } = setup('/lore', () => htmlResponse(legacyHome('/lore')));
	await expect(
		preflightRelease(run(), { ...latest, previousRelease: older.snapshot.version }),
	).rejects.toThrow('missing');
	publish(older);
	await expect(preflightRelease(run(), { ...latest, previousRelease: 'v0.0.0' })).rejects.toThrow(
		'disagree',
	);
	await expect(preparePublication(run())).rejects.toThrow('missing');
	publish(latest);
	await expect(preparePublication(run())).rejects.toThrow('disagree');
});

it.each(['/', '/lore'])('retains older releases and the reviewed preview at %s', async (base) => {
	const { older, latest, run, publish, deploy, smoke } = setup(base);
	publish(older);
	const first = run(older.snapshot.version);
	const preview = buildSnapshot(root, { version: 'next', base });
	await preparePublication({
		...first,
		request: { ...first.request, refresh: true },
		previewBuild: { dist: preview.dist, commit: preview.snapshot.commit },
	});
	const live = deploy(first.work);
	const candidate = { ...latest, previousRelease: older.snapshot.version };
	const index = await preflightRelease(run(), candidate);
	expect(index.versions.map((v) => v.version)).toEqual([
		request.tag,
		older.snapshot.version,
		'next',
	]);
	publish(latest);
	const automatic = run();
	const inputs = { ...automatic.request, expectedIndex: sha256(metadataBytes(index)) };
	expect(await preparePublication({ ...automatic, request: inputs })).toEqual(index);
	expect(smoke).toHaveBeenCalledWith(
		join(automatic.work, 'pages/next'),
		base === '/' ? '/next' : '/lore/next',
	);
	writeFileSync(join(live, 'next/site.js'), 'changed');
	await expect(preparePublication(run())).rejects.toThrow('preview has changed');
	writeFileSync(join(live, 'next/paths.json'), '["../outside.js"]');
	await expect(preparePublication(run())).rejects.toThrow('Unsafe');
});

it('blocks a release on missing prior docs, a bad local archive or a failed root check', async () => {
	const { older, latest, run, smoke, publish } = setup();
	const candidate = { ...latest, previousRelease: 'v0.0.0' };
	await expect(
		preflightRelease(run(), { ...candidate, previousRelease: older.snapshot.version }),
	).rejects.toThrow('missing');
	await expect(preflightRelease(run(), { ...candidate, archive: older.archive })).rejects.toThrow();
	smoke.mockRejectedValueOnce(new Error('Root failed.'));
	await expect(preflightRelease(run(), candidate)).rejects.toThrow('Root failed');
	publish(older);
	await expect(preflightRelease(run(), candidate)).rejects.toThrow('disagree');
	publish(latest);
	await expect(preparePublication(run())).rejects.toThrow('disagree');
});

it('fails candidate verification when a retained release fails its smoke check', async () => {
	const { older, latest, run, publish, deploy } = setup();
	publish(older);
	const first = run(older.snapshot.version);
	await preparePublication(first);
	deploy(first.work);
	const smoke = async (_dist: string, base: string) => {
		if (base === `/lore/${older.snapshot.version}`) throw new Error('Broken historical link.');
	};
	await expect(
		preflightRelease({ ...run(), smoke }, { ...latest, previousRelease: older.snapshot.version }),
	).rejects.toThrow('Broken historical link');
});

it('rejects unavailable or malformed history and mismatched automatic publication', async () => {
	const { latest, publish, run, deploy, refs } = setup();
	publish(latest);
	const changed = { ...request, expectedIndex: 'c'.repeat(64) };
	await expect(preparePublication({ ...run(), request: changed })).rejects.toThrow('pre-release');
	const unavailable = async () => new Response(null, { status: 503 });
	await expect(preparePublication({ ...run(), fetchSite: unavailable })).rejects.toThrow('503');
	const first = run();
	await preparePublication(first);
	const live = deploy(first.work);
	refs.length = 0;
	await expect(preparePublication(run())).rejects.toThrow('missing');
	refs.push({ ref: `refs/tags/${request.tag}` });
	writeFileSync(join(live, 'versions.json'), '{}');
	await expect(preparePublication(run())).rejects.toThrow('schema');
	rmSync(join(live, 'versions.json'));
	await expect(preparePublication(run())).rejects.toThrow('Missing versions.json');
});

it('checks every archive against its tag and retries without overwriting prior releases', async () => {
	const { older, latest, publish, run, deploy, records, smoke } = setup();
	publish(older);
	const first = run(older.snapshot.version);
	const original = await preparePublication(first);
	const live = deploy(first.work);
	publish(latest);
	await expect(preparePublication(run(older.snapshot.version))).rejects.toThrow('disagree');
	smoke.mockRejectedValueOnce(new Error('Broken anchor.'));
	await expect(preparePublication(run())).rejects.toThrow('anchor');
	records.delete('releases/assets/1');
	await expect(preparePublication(run())).rejects.toThrow('Missing');
	records.set('releases/assets/1', Buffer.alloc(older.archive.length));
	await expect(preparePublication(run())).rejects.toThrow('tested asset');
	records.set('releases/assets/1', older.archive);
	const retry = run();
	const index = await preparePublication(retry);
	expect(index.versions.map((v) => v.version)).toEqual([request.tag, older.snapshot.version]);
	expect(readFileSync(join(live, 'versions.json'))).toEqual(metadataBytes(original));
	deploy(retry.work);
	expect(await preparePublication(run(older.snapshot.version))).toEqual(index);
});
