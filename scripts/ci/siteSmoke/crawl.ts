import { performance } from 'node:perf_hooks';
import { type HtmlInspection, inspectHtml } from './html.ts';
import type { AssetKind, SmokeFinding, TimingEntry } from './types.ts';

interface FetchResult {
	readonly ok: true;
	readonly status: number;
	readonly contentType: string;
	readonly bytes: number;
	readonly text: string;
	readonly ms: number;
}

interface FetchFailure {
	readonly ok: false;
	readonly error: string;
	readonly ms: number;
}

export interface CrawlState {
	readonly origin: string;
	readonly base: string;
	readonly timeoutMs: number;
	readonly maxPages: number;
	readonly maxAssets: number;
	readonly pageQueue: Array<{ readonly url: string; readonly referrer?: string }>;
	readonly visitedPages: Set<string>;
	readonly pageIds: Map<string, ReadonlySet<string>>;
	readonly pendingFragments: Array<{
		readonly targetUrl: string;
		readonly fragment: string;
		readonly referrer: string;
	}>;
	readonly assets: Map<string, { readonly kind: AssetKind; readonly referrer: string }>;
	readonly timings: TimingEntry[];
	readonly findings: SmokeFinding[];
}

const EXPECTED_ASSET_MIME: Readonly<Record<AssetKind, readonly string[]>> = {
	script: ['javascript', 'ecmascript'],
	stylesheet: ['text/css'],
	image: ['image/'],
	icon: ['image/', 'application/octet-stream'],
};

function isSubpathViolation(raw: string, base: string): boolean {
	if (base === '/' || !raw.startsWith('/') || raw.startsWith('//')) return false;
	return raw !== base && !raw.startsWith(`${base}/`);
}

async function fetchResource(url: string, timeoutMs: number): Promise<FetchResult | FetchFailure> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	const start = performance.now();
	try {
		const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
		const buffer = await response.arrayBuffer();
		const ms = Math.round((performance.now() - start) * 100) / 100;
		const contentType = response.headers.get('content-type') ?? '';
		const text = contentType.toLowerCase().includes('text/html')
			? new TextDecoder().decode(buffer)
			: '';
		return { ok: true, status: response.status, contentType, bytes: buffer.byteLength, text, ms };
	} catch (error) {
		const ms = Math.round((performance.now() - start) * 100) / 100;
		return { ok: false, error: error instanceof Error ? error.message : String(error), ms };
	} finally {
		clearTimeout(timer);
	}
}

function recordDomAndHygiene(
	pageUrl: string,
	html: HtmlInspection,
	findings: SmokeFinding[],
): void {
	if (!html.title) findings.push({ kind: 'dom', url: pageUrl, message: 'Missing <title> element' });
	if (!html.hasMain) {
		findings.push({ kind: 'dom', url: pageUrl, message: 'Missing <main id="main"> landmark' });
	}
	if (!html.hasH1) findings.push({ kind: 'dom', url: pageUrl, message: 'Missing <h1> heading' });
	if (!html.hasThemeToggle) {
		findings.push({
			kind: 'dom',
			url: pageUrl,
			message: 'Missing #theme-toggle hook for site.js',
		});
	}
	for (const anchorId of html.tocAnchors) {
		if (!html.ids.has(anchorId)) {
			findings.push({
				kind: 'anchor',
				url: `${pageUrl}#${anchorId}`,
				referrer: pageUrl,
				message: `TOC link target #${anchorId} not found on page`,
			});
		}
	}
	for (const leaked of html.leakedPaths) {
		findings.push({
			kind: 'hygiene',
			url: pageUrl,
			message: `Potential workstation path leaked in rendered HTML: ${leaked}`,
		});
	}
}

function enqueuePageLinks(pageUrl: string, html: HtmlInspection, state: CrawlState): void {
	for (const raw of html.anchors) {
		if (!raw || /^(?:mailto:|tel:|javascript:|data:)/i.test(raw)) continue;
		if (raw.startsWith('#')) {
			const id = raw.slice(1);
			if (id && !html.ids.has(id)) {
				state.findings.push({
					kind: 'anchor',
					url: `${pageUrl}${raw}`,
					referrer: pageUrl,
					message: `In-page anchor #${id} has no matching element id`,
				});
			}
			continue;
		}
		if (isSubpathViolation(raw, state.base)) {
			state.findings.push({
				kind: 'subpath',
				url: raw,
				referrer: pageUrl,
				message: `Internal link "${raw}" is missing base prefix "${state.base}"`,
			});
			continue;
		}
		let resolved: URL;
		try {
			resolved = new URL(raw, pageUrl);
		} catch {
			continue;
		}
		if (resolved.origin !== state.origin) continue;
		const fragment = resolved.hash.slice(1);
		resolved.hash = '';
		if (fragment) {
			state.pendingFragments.push({ targetUrl: resolved.href, fragment, referrer: pageUrl });
		}
		if (!state.visitedPages.has(resolved.href) && state.visitedPages.size < state.maxPages) {
			state.visitedPages.add(resolved.href);
			state.pageQueue.push({ url: resolved.href, referrer: pageUrl });
		}
	}
}

function enqueuePageAssets(pageUrl: string, html: HtmlInspection, state: CrawlState): void {
	for (const asset of html.assets) {
		if (/^data:/i.test(asset.raw)) continue;
		if (isSubpathViolation(asset.raw, state.base)) {
			state.findings.push({
				kind: 'subpath',
				url: asset.raw,
				referrer: pageUrl,
				message: `${asset.kind} asset "${asset.raw}" is missing base prefix "${state.base}"`,
			});
			continue;
		}
		let resolved: URL;
		try {
			resolved = new URL(asset.raw, pageUrl);
		} catch {
			continue;
		}
		if (resolved.origin !== state.origin) continue;
		resolved.hash = '';
		if (!state.assets.has(resolved.href) && state.assets.size < state.maxAssets) {
			state.assets.set(resolved.href, { kind: asset.kind, referrer: pageUrl });
		}
	}
}

/** Crawl queued same-origin HTML pages, verifying HTTP status, DOM hooks, links and hygiene. */
export async function crawlPages(state: CrawlState): Promise<void> {
	while (state.pageQueue.length > 0) {
		const next = state.pageQueue.shift();
		if (!next) continue;
		const result = await fetchResource(next.url, state.timeoutMs);
		if (!result.ok) {
			state.findings.push({
				kind: 'http',
				url: next.url,
				message: `Request failed: ${result.error}`,
				...(next.referrer ? { referrer: next.referrer } : {}),
			});
			continue;
		}
		state.timings.push({
			url: next.url,
			kind: 'page',
			status: result.status,
			ms: result.ms,
			bytes: result.bytes,
		});
		if (result.status !== 200 || !result.contentType.toLowerCase().includes('text/html')) {
			state.findings.push({
				kind: 'http',
				url: next.url,
				status: result.status,
				message: `Expected HTTP 200 text/html, got ${result.status} (${result.contentType || 'unknown'})`,
				...(next.referrer ? { referrer: next.referrer } : {}),
			});
			continue;
		}
		const inspection = inspectHtml(result.text);
		state.pageIds.set(next.url, inspection.ids);
		recordDomAndHygiene(next.url, inspection, state.findings);
		enqueuePageLinks(next.url, inspection, state);
		enqueuePageAssets(next.url, inspection, state);
	}
}

/** Fetch queued same-origin scripts, stylesheets, images and icons and verify MIME and size. */
export async function verifyAssets(state: CrawlState): Promise<void> {
	for (const [assetUrl, meta] of state.assets) {
		const result = await fetchResource(assetUrl, state.timeoutMs);
		if (!result.ok) {
			state.findings.push({
				kind: 'asset',
				url: assetUrl,
				referrer: meta.referrer,
				message: `Failed to fetch ${meta.kind} asset: ${result.error}`,
			});
			continue;
		}
		state.timings.push({
			url: assetUrl,
			kind: 'asset',
			status: result.status,
			ms: result.ms,
			bytes: result.bytes,
		});
		const contentType = result.contentType.toLowerCase();
		const mimeOk = EXPECTED_ASSET_MIME[meta.kind].some((prefix) => contentType.includes(prefix));
		if (result.status !== 200 || result.bytes === 0 || !mimeOk) {
			state.findings.push({
				kind: 'asset',
				url: assetUrl,
				referrer: meta.referrer,
				status: result.status,
				message: `Invalid ${meta.kind} asset (${result.status}, ${result.bytes} B, ${result.contentType || 'unknown'})`,
			});
		}
	}
}

/** Verify cross-page #fragment links against element IDs collected during crawling. */
export function verifyCrossPageFragments(state: CrawlState): void {
	const seen = new Set<string>();
	for (const pending of state.pendingFragments) {
		const ids = state.pageIds.get(pending.targetUrl);
		if (!ids || ids.has(pending.fragment)) continue;
		const key = `${pending.referrer}|${pending.targetUrl}#${pending.fragment}`;
		if (seen.has(key)) continue;
		seen.add(key);
		state.findings.push({
			kind: 'anchor',
			url: `${pending.targetUrl}#${pending.fragment}`,
			referrer: pending.referrer,
			message: `Cross-page anchor #${pending.fragment} not found on target page`,
		});
	}
}
