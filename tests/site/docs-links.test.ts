import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SITE_DEMO_SPECS, discoverSiteDemos } from '../../site/src/lib/demos.ts';
import {
	buildDocRecord,
	extractMarkdownSummary,
	extractMarkdownTitle,
	sortDocRecords,
	statusToBadgeTone,
} from '../../site/src/lib/docs.ts';
import { enhanceDocHtml, wrapMarkdownTables } from '../../site/src/lib/enhance-doc-html.ts';
import { withBase } from '../../site/src/lib/paths.ts';
import {
	docPathToRoute,
	docPathToSlug,
	repoSourceUrl,
	rewriteDocHref,
	rewriteDocLinksInHtml,
} from '../../site/src/lib/rewrite-doc-links.ts';
import { resolveDocsBuild } from '../../site/src/lib/version.ts';

const tempDirs: string[] = [];
const versions = { version: '1.2.3', siteVersion: '1.2.3' };
const local = resolveDocsBuild(versions);
const project = resolveDocsBuild({ ...versions, base: '/lore' });

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('site path and link helpers', () => {
	const published = new Set([
		'README.md',
		'architecture/overview.md',
		'guides/manage-projects.md',
		'reference/cli.md',
	]);

	it('normalizes base URLs consistently', () => {
		expect(withBase('/', '/')).toBe('/');
		expect(withBase('/docs/guides/manage-projects/', '/')).toBe('/docs/guides/manage-projects/');
		expect(withBase('/', '/lore')).toBe('/lore/');
		expect(withBase('/docs/guides/manage-projects/', '/lore')).toBe(
			'/lore/docs/guides/manage-projects/',
		);
		expect(withBase('https://example.com', '/lore')).toBe('https://example.com');
		expect(withBase('#top', '/lore')).toBe('#top');
	});

	it('maps docs-relative paths to slugs and Astro routes', () => {
		expect(docPathToSlug('README.md')).toBe('');
		expect(docPathToRoute('README.md')).toBe('/docs/');
		expect(docPathToSlug('reference/cli.md')).toBe('reference/cli');
		expect(docPathToRoute('reference/cli.md')).toBe('/docs/reference/cli/');
		expect(docPathToSlug('guides/manage-projects.md')).toBe('guides/manage-projects');
		expect(docPathToRoute('guides/manage-projects.md')).toBe('/docs/guides/manage-projects/');
	});

	it('rewrites public Markdown links and honors base paths', () => {
		expect(
			rewriteDocHref(
				'../reference/cli.md#cli-setup',
				'guides/manage-projects.md',
				published,
				local,
			),
		).toBe('/docs/reference/cli/#cli-setup');

		const withIndex = new Set([...published, 'architecture/README.md']);
		expect(rewriteDocHref('architecture/', 'README.md', withIndex, project)).toBe(
			'/lore/docs/architecture/',
		);

		expect(
			rewriteDocHref('../../docs/decisions/0004-ownership.md', 'README.md', published, local),
		).toBe('https://github.com/staleco/lore/blob/main/docs/decisions/0004-ownership.md');
	});

	it('resolves repo-level links outside the public tree and preserves external URLs', () => {
		expect(rewriteDocHref('../../README.md', 'README.md', published, local)).toBe(
			'https://github.com/staleco/lore/blob/main/README.md',
		);
		expect(
			rewriteDocHref(
				'../../../src/core/documentEngine.ts',
				'architecture/overview.md',
				published,
				local,
			),
		).toBe('https://github.com/staleco/lore/blob/main/src/core/documentEngine.ts');
		expect(
			rewriteDocHref('../../../site/index.html', 'guides/manage-projects.md', published, project),
		).toBe('/lore/');
		expect(
			rewriteDocHref('../../../site/cli.html#tui', 'guides/manage-projects.md', published, project),
		).toBe('/lore/cli/#tui');
		expect(rewriteDocHref('https://example.com/a.md', 'README.md', published, local)).toBe(
			'https://example.com/a.md',
		);
		expect(rewriteDocHref('#local-section', 'README.md', published, local)).toBe('#local-section');
	});

	it.each([
		['/', 'v1.2.3', '/v1.2.3/', 'v1.2.3'],
		['/lore', 'v1.2.3', '/lore/v1.2.3/', 'v1.2.3'],
		['/lore', 'next', '/lore/next/', 'main'],
	])('keeps %s builds for %s on their own routes and revision', (base, target, path, ref) => {
		const build = resolveDocsBuild({ ...versions, base, target });
		const html = [
			'<a href="../reference/cli.md#cli-setup">Setup</a>',
			'<a href="../reference/cli.md#docker">Docker</a>',
			'<a href="../../../site/cli.html#tui">TUI</a>',
			'<a href="../../../package.json#L2">Manifest</a>',
			'<a href="../../../docs/guides/cloudflare.md#troubleshooting">Publish</a>',
			'<a href="../assets/banner.svg">Banner</a>',
		].join('');
		const result = enhanceDocHtml(html, 'guides/manage-projects.md', published, build);
		expect(result).toContain(`href="${path}docs/reference/cli/#cli-setup"`);
		expect(result).toContain(`href="${path}docs/reference/cli/#docker"`);
		expect(result).toContain(`href="${path}cli/#tui"`);
		expect(result).toContain(`href="https://github.com/staleco/lore/blob/${ref}/package.json#L2"`);
		expect(result).toContain(
			`href="https://github.com/staleco/lore/blob/${ref}/docs/guides/cloudflare.md#troubleshooting"`,
		);
		expect(result).toContain(
			`href="${repoSourceUrl('packages/docs-public/assets/banner.svg', build)}"`,
		);
		expect(withBase('/site.js', build.base)).toBe(`${path}site.js`);
	});

	it('rewrites anchor tags in rendered HTML', () => {
		const html =
			'<p>See <a href="../reference/cli.md#cli-setup">CLI</a> and <a href="https://example.com">web</a>.</p>';
		expect(rewriteDocLinksInHtml(html, 'guides/manage-projects.md', published, project)).toBe(
			'<p>See <a href="/lore/docs/reference/cli/#cli-setup">CLI</a> and <a href="https://example.com">web</a>.</p>',
		);
	});
});

describe('site docs metadata helpers', () => {
	it('extracts title, summary, and ADR metadata without requiring frontmatter', () => {
		const body = [
			'# Manage `projects` in [Lore](overview.md)',
			'',
			'Register a project policy once and link each checkout cleanly.',
			'',
			'## Steps',
		].join('\n');

		expect(extractMarkdownTitle(body, 'fallback')).toBe('Manage projects in Lore');
		expect(extractMarkdownSummary(body)).toBe(
			'Register a project policy once and link each checkout cleanly.',
		);

		const adr = buildDocRecord('architecture/0004-ownership.md', '# Ownership\n\nBody.', {
			number: '0004',
			title: 'Project and developer ownership',
			date: '2026-12-14',
			status: 'accepted',
		});
		expect(adr.title).toBe('ADR 0004 — Project and developer ownership');
		expect(adr.category).toBe('architecture');
		expect(adr.route).toBe('/docs/architecture/0004-ownership/');
		expect(statusToBadgeTone(adr.status)).toBe('verified');
	});

	it('sorts docs by category order with README indexes first', () => {
		const sorted = sortDocRecords([
			buildDocRecord('architecture/overview.md', '# Architecture'),
			buildDocRecord('guides/manage-projects.md', '# Manage'),
			buildDocRecord('reference/cli.md', '# CLI'),
			buildDocRecord('README.md', '# Index'),
		]);
		expect(sorted.map((d) => d.docPath)).toEqual([
			'README.md',
			'guides/manage-projects.md',
			'reference/cli.md',
			'architecture/overview.md',
		]);
	});
});

describe('markdown HTML enhancement and demo asset discovery', () => {
	it('wraps rendered tables in horizontal scroll containers without touching escaped code', () => {
		const html = [
			'<p>Intro</p>',
			'<table><thead><tr><th>Col</th></tr></thead><tbody><tr><td>Val</td></tr></tbody></table>',
			'<pre><code>&lt;table&gt;literal&lt;/table&gt;</code></pre>',
		].join('\n');
		const wrapped = wrapMarkdownTables(html);
		expect(wrapped).toContain('<div class="table-wrap"><table>');
		expect(wrapped).toContain('</table></div>');
		expect(wrapped).toContain('<pre><code>&lt;table&gt;literal&lt;/table&gt;</code></pre>');
	});

	it('rewrites doc links and wraps tables together via enhanceDocHtml', () => {
		const published = new Set(['README.md', 'reference/cli.md']);
		const html = '<table><tr><td><a href="reference/cli.md">CLI</a></td></tr></table>';
		expect(enhanceDocHtml(html, 'README.md', published, project)).toBe(
			'<div class="table-wrap"><table><tr><td><a href="/lore/docs/reference/cli/">CLI</a></td></tr></table></div>',
		);
	});

	it('discovers regular non-empty demo captures and ignores symlinks or empty files', () => {
		const dir = mkdtempSync(join(tmpdir(), 'lore-site-demos-'));
		tempDirs.push(dir);
		expect(discoverSiteDemos(dir).every((demo) => !demo.available)).toBe(true);

		const realGif = join(dir, 'tui-browse.gif');
		const emptySvg = join(dir, 'cli-list.svg');
		const externalSvg = join(dir, 'outside.svg');
		writeFileSync(realGif, 'GIF89a-synthetic');
		writeFileSync(emptySvg, '');
		writeFileSync(externalSvg, '<svg></svg>');
		symlinkSync(externalSvg, join(dir, 'cli-search.svg'));

		const found = discoverSiteDemos(dir);
		expect(found).toHaveLength(SITE_DEMO_SPECS.length);
		expect(found.find((d) => d.id === 'tui-browse')?.available).toBe(true);
		expect(found.find((d) => d.id === 'tui-browse')?.publicPath).toBe('/demos/tui-browse.gif');
		expect(found.find((d) => d.id === 'cli-list')?.available).toBe(false);
		expect(found.find((d) => d.id === 'cli-search')?.available).toBe(false);
	});
});
