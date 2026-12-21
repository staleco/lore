import { rewriteDocLinksInHtml } from './rewrite-doc-links.ts';
import type { DocsBuild } from './version.ts';

/** Wrap rendered Markdown tables in a horizontal scroll container without altering code blocks. */
export function wrapMarkdownTables(html: string): string {
	return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tableHtml) => {
		return `<div class="table-wrap">${tableHtml}</div>`;
	});
}

/** Rewrite relative Markdown links and wrap tables for responsive rendering inside .prose. */
export function enhanceDocHtml(
	html: string,
	sourceDocPath: string,
	publishedDocs: ReadonlySet<string>,
	build: DocsBuild,
): string {
	return wrapMarkdownTables(rewriteDocLinksInHtml(html, sourceDocPath, publishedDocs, build));
}
