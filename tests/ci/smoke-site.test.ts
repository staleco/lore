import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatSmokeReport } from '../../scripts/docs/siteSmoke/report.ts';
import { runSiteSmoke } from '../../scripts/docs/siteSmoke/runner.ts';
import { startStaticSiteServer } from '../../scripts/docs/siteSmoke/server.ts';
import { parseSmokeCliArgs } from '../../scripts/docs/smoke-site.ts';

const tempDirs: string[] = [];
const SMOKE_SCRIPT = resolve(import.meta.dirname, '../../scripts/docs/smoke-site.ts');

function makeTempDist(files: Record<string, string>): string {
	const dir = mkdtempSync(join(tmpdir(), 'lore-site-smoke-'));
	tempDirs.push(dir);
	for (const [relativePath, content] of Object.entries(files)) {
		const target = join(dir, relativePath);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	return dir;
}

function pageHtml(options: {
	readonly base?: string;
	readonly title?: string;
	readonly body?: string;
	readonly toc?: readonly string[];
	readonly extraHead?: string;
	readonly scriptHref?: string;
	readonly cssHref?: string;
}): string {
	const prefix = options.base && options.base !== '/' ? options.base : '';
	const css = options.cssHref ?? `${prefix}/_astro/base.css`;
	const js = options.scriptHref ?? `${prefix}/site.js`;
	const tocHtml =
		options.toc && options.toc.length > 0
			? `<ul class="toc-list">${options.toc.map((id) => `<li><a href="#${id}">${id}</a></li>`).join('')}</ul>`
			: '';
	return [
		'<!doctype html><html lang="en"><head>',
		`<title>${options.title ?? 'Lore Docs'}</title>`,
		'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist">',
		`<link rel="stylesheet" href="${css}">`,
		options.extraHead ?? '',
		'</head><body id="top">',
		`<header><button id="theme-toggle" type="button">Theme</button><a href="${prefix}/">Home</a></header>`,
		`<main id="main"><h1 id="intro">Heading</h1>${options.body ?? ''}</main>`,
		tocHtml,
		`<script src="${js}" defer></script>`,
		'</body></html>',
	].join('');
}

function makeHealthySite(base = '/'): string {
	const prefix = base === '/' ? '' : base;
	return makeTempDist({
		'index.html': pageHtml({
			base,
			body: `<a href="${prefix}/cli/#usage">CLI</a><a href="${prefix}/docs/guide/">Guide</a>`,
		}),
		'getting-started/index.html': pageHtml({ base }),
		'cli/index.html': pageHtml({
			base,
			body: '<section id="usage">Usage</section><a href="#top">Top</a>',
			toc: ['intro', 'usage'],
		}),
		'mcp/index.html': pageHtml({ base }),
		'clients/index.html': pageHtml({ base }),
		'docs/index.html': pageHtml({ base, body: `<a href="${prefix}/docs/guide/">Guide</a>` }),
		'docs/guide/index.html': pageHtml({
			base,
			body: '<pre><code>TRIAL_CONFIG="$TRIAL_ROOT/home/.config"</code></pre>',
		}),
		'_astro/base.css': 'body { color: #111; }\n',
		'site.js': '(() => {})();\n',
	});
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('smoke-site runner', () => {
	it('passes on a healthy synthetic site at root and subpath /lore', async () => {
		const rootDist = makeHealthySite('/');
		const rootReport = await runSiteSmoke({ dist: rootDist, base: '/' });
		expect(rootReport.ok).toBe(true);
		expect(rootReport.findings).toEqual([]);
		expect(rootReport.checkedPages).toBe(7);
		expect(rootReport.checkedAssets).toBe(2);

		const subpathDist = makeHealthySite('/lore');
		const subpathReport = await runSiteSmoke({ dist: subpathDist, base: '/lore' });
		expect(subpathReport.ok).toBe(true);
		expect(subpathReport.findings).toEqual([]);
		expect(subpathReport.base).toBe('/lore');
	});

	it('flags subpath omissions when serving under a non-root base', async () => {
		const dist = makeTempDist({
			'index.html': pageHtml({
				base: '/lore',
				body: '<a href="/cli/">Broken root link</a>',
				scriptHref: '/site.js',
			}),
			'getting-started/index.html': pageHtml({ base: '/lore' }),
			'cli/index.html': pageHtml({ base: '/lore' }),
			'mcp/index.html': pageHtml({ base: '/lore' }),
			'clients/index.html': pageHtml({ base: '/lore' }),
			'docs/index.html': pageHtml({ base: '/lore' }),
			'_astro/base.css': 'body {}\n',
			'site.js': '(() => {})();\n',
		});

		const report = await runSiteSmoke({ dist, base: '/lore' });
		expect(report.ok).toBe(false);
		expect(report.findings.some((f) => f.kind === 'subpath' && f.url === '/cli/')).toBe(true);
		expect(report.findings.some((f) => f.kind === 'subpath' && f.url === '/site.js')).toBe(true);
	});

	it('detects 404 links, invalid assets, missing DOM hooks, bad anchors, leaks and symlinks', async () => {
		const dist = makeTempDist({
			'index.html': [
				'<!doctype html><html><head><link rel="stylesheet" href="/_astro/empty.css"></head><body>',
				'<a href="/missing-page/">Missing</a>',
				'<a href="/cli/#missing-section">Bad cross anchor</a>',
				'<p>Leaked path: /home/sampleuser/repo/secret.md</p>',
				'<ul class="toc-list"><li><a href="#nope">Nope</a></li></ul>',
				'<script src="/missing.js" defer></script>',
				'</body></html>',
			].join(''),
			'cli/index.html': pageHtml({ base: '/' }),
			'_astro/empty.css': '',
			'_astro/base.css': 'body {}\n',
			'site.js': '(() => {})();\n',
		});
		symlinkSync(join(dist, 'site.js'), join(dist, 'alias.js'));

		const report = await runSiteSmoke({ dist, base: '/', entryRoutes: ['/', '/cli/'] });
		expect(report.ok).toBe(false);
		const kinds = new Set(report.findings.map((f) => f.kind));
		expect(kinds).toContain('http');
		expect(kinds).toContain('asset');
		expect(kinds).toContain('dom');
		expect(kinds).toContain('anchor');
		expect(kinds).toContain('hygiene');
		expect(report.findings.some((f) => f.message.includes('symlink'))).toBe(true);
		expect(report.findings.some((f) => f.message.includes('workstation path'))).toBe(true);
	});

	it('supports post-deploy --url mode, latency budgets and markdown git hints', async () => {
		const dist = makeHealthySite('/lore');
		const server = await startStaticSiteServer(dist, '/lore');
		try {
			const okReport = await runSiteSmoke({ url: `${server.origin}/lore/` });
			expect(okReport.ok).toBe(true);
			expect(okReport.base).toBe('/lore');
		} finally {
			await server.close();
		}

		const failingServer = createServer((_req, res) => {
			res.writeHead(500, { 'content-type': 'text/plain' });
			res.end('boom');
		});
		await new Promise<void>((done) => failingServer.listen(0, '127.0.0.1', () => done()));
		const addr = failingServer.address();
		if (!addr || typeof addr === 'string') throw new Error('Expected TCP port');
		try {
			const report = await runSiteSmoke({
				url: `http://127.0.0.1:${addr.port}/`,
				entryRoutes: ['/'],
				maxP95Ms: -1,
				gitHints: true,
				runGit: (_args, _cwd) => 'abc1234 Dev Name: fix(site): update header\n',
			});
			expect(report.ok).toBe(false);
			expect(report.findings.some((f) => f.kind === 'http' && f.status === 500)).toBe(true);
			expect(report.findings.some((f) => f.kind === 'budget')).toBe(true);
			expect(report.gitHints.length).toBeGreaterThan(0);

			const markdown = formatSmokeReport(report, 'markdown');
			expect(markdown).toContain('## Site Smoke Report (FAIL)');
			expect(markdown).toContain('### Likely owning changes');
			expect(markdown).toContain('abc1234 Dev Name: fix(site): update header');
		} finally {
			await new Promise<void>((done) => failingServer.close(() => done()));
		}
	});
});

describe('smoke-site CLI contract', () => {
	it('validates mutually exclusive target flags and numeric options', () => {
		expect(() => parseSmokeCliArgs([])).toThrow('Provide either --dist or --url');
		expect(() => parseSmokeCliArgs(['--dist', 'a', '--url', 'http://127.0.0.1'])).toThrow(
			'Cannot combine --dist and --url',
		);
		expect(() => parseSmokeCliArgs(['--dist', 'a', '--format', 'xml'])).toThrow('Invalid --format');
		expect(() => parseSmokeCliArgs(['--dist', 'a', '--timeout-ms', '0'])).toThrow(
			'positive integer',
		);
		const parsed = parseSmokeCliArgs([
			'--dist',
			'site/dist',
			'--base',
			'/lore',
			'--format',
			'json',
			'--git-hints',
		]);
		expect(parsed.format).toBe('json');
		expect(parsed.options.base).toBe('/lore');
		expect(parsed.options.gitHints).toBe(true);
	});

	it('returns exit 2 on invalid args and exit 0 with strict JSON on a healthy site', () => {
		const bad = spawnSync(process.execPath, [SMOKE_SCRIPT, '--unknown'], { encoding: 'utf8' });
		expect(bad.status).toBe(2);
		expect(bad.stderr).toContain('Unknown argument');

		const dist = makeHealthySite('/');
		const good = spawnSync(process.execPath, [SMOKE_SCRIPT, '--dist', dist, '--format', 'json'], {
			encoding: 'utf8',
		});
		expect(good.status).toBe(0);
		expect(good.stderr).toBe('');
		const parsed = JSON.parse(good.stdout) as { ok: boolean; checkedPages: number };
		expect(parsed.ok).toBe(true);
		expect(parsed.checkedPages).toBe(7);
	});
});
