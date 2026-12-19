import type { AssetKind } from './types.ts';

export interface AssetReference {
	readonly kind: AssetKind;
	readonly raw: string;
}

export interface HtmlInspection {
	readonly title: string | null;
	readonly hasMain: boolean;
	readonly hasH1: boolean;
	readonly hasThemeToggle: boolean;
	readonly ids: ReadonlySet<string>;
	readonly anchors: readonly string[];
	readonly tocAnchors: readonly string[];
	readonly assets: readonly AssetReference[];
	readonly leakedPaths: readonly string[];
}

const WORKSTATION_PATH_PATTERN = /(?:^|[\s"'(=])(\/(?:Users|home)\/[A-Za-z0-9._-]+\/[^\s"'<>)]*)/g;

function readAttribute(attrs: string, name: string): string | null {
	const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, 'i');
	const match = attrs.match(pattern);
	const value = match?.[1] ?? match?.[2] ?? match?.[3];
	return value !== undefined ? value.trim() : null;
}

function stripNonDomBlocks(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
		.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, '')
		.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, '');
}

function extractScriptAssets(html: string): AssetReference[] {
	const withoutComments = html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, '')
		.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, '');
	const assets: AssetReference[] = [];
	for (const match of withoutComments.matchAll(/<script\b([^>]*)>/gi)) {
		const src = readAttribute(match[1] ?? '', 'src');
		if (src) assets.push({ kind: 'script', raw: src });
	}
	return assets;
}

function extractLinkAndImageAssets(cleaned: string): AssetReference[] {
	const assets: AssetReference[] = [];
	for (const match of cleaned.matchAll(/<link\b([^>]*)>/gi)) {
		const attrs = match[1] ?? '';
		const rel = (readAttribute(attrs, 'rel') ?? '').toLowerCase();
		const href = readAttribute(attrs, 'href');
		if (!href) continue;
		const tokens = rel.split(/\s+/);
		if (tokens.includes('stylesheet')) {
			assets.push({ kind: 'stylesheet', raw: href });
		} else if (tokens.includes('icon')) {
			assets.push({ kind: 'icon', raw: href });
		}
	}
	for (const match of cleaned.matchAll(/<img\b([^>]*)>/gi)) {
		const src = readAttribute(match[1] ?? '', 'src');
		if (src) assets.push({ kind: 'image', raw: src });
	}
	return assets;
}

function extractTocAnchors(cleaned: string): string[] {
	const tocAnchors: string[] = [];
	const tocPattern =
		/<ul\b[^>]*class\s*=\s*["'][^"']*\btoc-list\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i;
	const tocMatch = cleaned.match(tocPattern);
	if (!tocMatch?.[1]) return tocAnchors;
	for (const link of tocMatch[1].matchAll(/<a\b([^>]*)>/gi)) {
		const href = readAttribute(link[1] ?? '', 'href');
		if (href?.startsWith('#') && href.length > 1) {
			tocAnchors.push(href.slice(1));
		}
	}
	return tocAnchors;
}

function extractLeakedPaths(cleaned: string): string[] {
	const leaked = new Set<string>();
	for (const match of cleaned.matchAll(WORKSTATION_PATH_PATTERN)) {
		const value = match[1];
		if (value) leaked.add(value);
	}
	return [...leaked];
}

/** Parse structural DOM hooks, links, asset references and hygiene signals from rendered HTML. */
export function inspectHtml(html: string): HtmlInspection {
	const scriptAssets = extractScriptAssets(html);
	const cleaned = stripNonDomBlocks(html);
	const titleMatch = cleaned.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
	const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim() || null;

	const ids = new Set<string>();
	for (const match of cleaned.matchAll(/<[a-z][a-z0-9-]*\b([^>]*)>/gi)) {
		const id = readAttribute(match[1] ?? '', 'id');
		if (id) ids.add(id);
	}

	const anchors: string[] = [];
	for (const match of cleaned.matchAll(/<a\b([^>]*)>/gi)) {
		const href = readAttribute(match[1] ?? '', 'href');
		if (href) anchors.push(href);
	}

	const hasMain = /<main\b[^>]*\bid\s*=\s*["']main["']/i.test(cleaned);
	const hasH1 = /<h1\b[^>]*>/i.test(cleaned);
	const hasThemeToggle = ids.has('theme-toggle');

	return {
		title,
		hasMain,
		hasH1,
		hasThemeToggle,
		ids,
		anchors,
		tocAnchors: extractTocAnchors(cleaned),
		assets: [...scriptAssets, ...extractLinkAndImageAssets(cleaned)],
		leakedPaths: extractLeakedPaths(cleaned),
	};
}
