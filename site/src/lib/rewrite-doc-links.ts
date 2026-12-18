import { posix } from 'node:path';
import { withBase } from './paths.ts';

export const REPO_WEB_BASE = 'https://github.com/staleco/lore/blob/main/';

/** Convert a docs-relative Markdown path (e.g. "guides/manage-projects.md") to a URL slug. */
export function docPathToSlug(docPath: string): string {
	const clean = docPath.replace(/^\/+/, '').replace(/\.md$/i, '');
	if (clean === 'README') return '';
	if (clean.endsWith('/README')) return clean.slice(0, -'/README'.length);
	return clean;
}

/** Convert a docs-relative Markdown path to its Astro route path (without base prefix). */
export function docPathToRoute(docPath: string): string {
	const slug = docPathToSlug(docPath);
	return slug ? `/docs/${slug}/` : '/docs/';
}

/** Rewrite a single Markdown href found inside `sourceDocPath` (relative to `docs/`). */
export function rewriteDocHref(
	rawHref: string,
	sourceDocPath: string,
	publishedDocs: ReadonlySet<string>,
	baseUrl: string = '/',
): string {
	const href = rawHref.trim();
	if (!href || /^(?:https?:|mailto:|tel:|#|data:)/i.test(href)) {
		return rawHref;
	}

	const hashIndex = href.indexOf('#');
	const pathPart = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
	const hashPart = hashIndex >= 0 ? href.slice(hashIndex) : '';

	if (!pathPart) return rawHref;

	const sourceDir = posix.dirname(sourceDocPath);
	const resolvedFromDocs = posix.normalize(posix.join(sourceDir, pathPart));

	// Target stays inside docs/
	if (!resolvedFromDocs.startsWith('../') && resolvedFromDocs !== '..') {
		if (publishedDocs.has(resolvedFromDocs)) {
			return `${withBase(docPathToRoute(resolvedFromDocs), baseUrl)}${hashPart}`;
		}
		// Directory link like "decisions/" or "decisions" pointing to a folder README
		const asReadme = posix.join(resolvedFromDocs, 'README.md');
		if (publishedDocs.has(asReadme)) {
			return `${withBase(docPathToRoute(asReadme), baseUrl)}${hashPart}`;
		}
	}

	// Target resolves outside docs/ (e.g. ../README.md, ../../src/..., ../../site/...)
	const resolvedFromRepo = posix.normalize(posix.join('docs', resolvedFromDocs));
	if (!resolvedFromRepo.startsWith('../') && resolvedFromRepo !== '..') {
		if (resolvedFromRepo === 'site/index.html') {
			return `${withBase('/', baseUrl)}${hashPart}`;
		}
		const legacyPageMatch = resolvedFromRepo.match(
			/^site\/(getting-started|cli|mcp|clients)\.html$/,
		);
		if (legacyPageMatch?.[1]) {
			return `${withBase(`/${legacyPageMatch[1]}/`, baseUrl)}${hashPart}`;
		}
		return `${REPO_WEB_BASE}${resolvedFromRepo}${hashPart}`;
	}

	return rawHref;
}

/** Rewrite all `<a href="...">` targets inside rendered Markdown HTML. */
export function rewriteDocLinksInHtml(
	html: string,
	sourceDocPath: string,
	publishedDocs: ReadonlySet<string>,
	baseUrl: string = '/',
): string {
	return html.replace(
		/(<a\b[^>]*?\bhref=)(["'])([^"']+)\2/gi,
		(_full, prefix: string, quote: string, href: string) => {
			const rewritten = rewriteDocHref(href, sourceDocPath, publishedDocs, baseUrl);
			return `${prefix}${quote}${rewritten}${quote}`;
		},
	);
}
