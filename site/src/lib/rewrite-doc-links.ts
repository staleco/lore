import { posix } from 'node:path';
import { withBase } from './paths.ts';
import { PUBLIC_DOCS_ROOT } from './public-docs.ts';
import type { DocsBuild } from './version.ts';

/** Use the same revision for page sources and repository links in Markdown. */
export function repoSourceUrl(path: string, build: DocsBuild): string {
	return `https://github.com/staleco/lore/blob/${build.sourceRef}/${path}`;
}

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

/** Rewrite a Markdown href relative to its source within the public collection. */
export function rewriteDocHref(
	rawHref: string,
	sourceDocPath: string,
	publishedDocs: ReadonlySet<string>,
	build: DocsBuild,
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

	// Only documents in this build have site routes.
	if (!resolvedFromDocs.startsWith('../') && resolvedFromDocs !== '..') {
		if (publishedDocs.has(resolvedFromDocs)) {
			return `${withBase(docPathToRoute(resolvedFromDocs), build.base)}${hashPart}`;
		}
		// Directory link pointing to a folder README.
		const asReadme = posix.join(resolvedFromDocs, 'README.md');
		if (publishedDocs.has(asReadme)) {
			return `${withBase(docPathToRoute(asReadme), build.base)}${hashPart}`;
		}
	}

	// Other files, including developer guides, link to the same revision in the repository.
	const resolvedFromRepo = posix.join(PUBLIC_DOCS_ROOT, resolvedFromDocs);
	if (!resolvedFromRepo.startsWith('../') && resolvedFromRepo !== '..') {
		if (resolvedFromRepo === 'site/index.html') {
			return `${withBase('/', build.base)}${hashPart}`;
		}
		const legacyPageMatch = resolvedFromRepo.match(
			/^site\/(getting-started|cli|mcp|clients)\.html$/,
		);
		if (legacyPageMatch?.[1]) {
			return `${withBase(`/${legacyPageMatch[1]}/`, build.base)}${hashPart}`;
		}
		return `${repoSourceUrl(resolvedFromRepo, build)}${hashPart}`;
	}

	return rawHref;
}

/** Rewrite all `<a href="...">` targets inside rendered Markdown HTML. */
export function rewriteDocLinksInHtml(
	html: string,
	sourceDocPath: string,
	publishedDocs: ReadonlySet<string>,
	build: DocsBuild,
): string {
	return html.replace(
		/(<a\b[^>]*?\bhref=)(["'])([^"']+)\2/gi,
		(_full, prefix: string, quote: string, href: string) => {
			const rewritten = rewriteDocHref(href, sourceDocPath, publishedDocs, build);
			return `${prefix}${quote}${rewritten}${quote}`;
		},
	);
}
