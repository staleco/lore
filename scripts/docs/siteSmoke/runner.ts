import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { type CrawlState, crawlPages, verifyAssets, verifyCrossPageFragments } from './crawl.ts';
import { findSymlinksInTree, normalizeBase, startStaticSiteServer } from './server.ts';
import { collectGitHints, findLargestPayload, percentileMs } from './triage.ts';
import {
	type AssetKind,
	DEFAULT_ENTRY_ROUTES,
	DEFAULT_MAX_ASSETS,
	DEFAULT_MAX_PAGES,
	DEFAULT_TIMEOUT_MS,
	type SiteSmokeReport,
	type SmokeFinding,
	type SmokeOptions,
} from './types.ts';

interface TargetContext {
	readonly origin: string;
	readonly base: string;
	readonly target: string;
	readonly abortEarly?: boolean;
	readonly closeServer?: () => Promise<void>;
}

function joinBaseRoute(origin: string, base: string, route: string): string {
	const suffix = route.startsWith('/') ? route : `/${route}`;
	return base === '/' ? `${origin}${suffix}` : `${origin}${base}${suffix}`;
}

async function prepareTarget(
	options: SmokeOptions,
	findings: SmokeFinding[],
): Promise<TargetContext> {
	const base = normalizeBase(options.base);
	if (options.dist) {
		const symlinks = findSymlinksInTree(options.dist);
		for (const link of symlinks) {
			findings.push({
				kind: 'hygiene',
				url: link,
				message: `Unexpected symlink found inside dist directory: ${link}`,
			});
		}
		const target = `${options.dist} (base ${base})`;
		if (symlinks.includes('.')) return { origin: '', base, target, abortEarly: true };
		const server = await startStaticSiteServer(options.dist, base);
		return { origin: server.origin, base: server.base, target, closeServer: server.close };
	}
	if (options.url) {
		const parsed = new URL(options.url);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new Error(`Target URL must use http:// or https://: ${options.url}`);
		}
		const resolvedBase = options.base !== undefined ? base : normalizeBase(parsed.pathname);
		return { origin: parsed.origin, base: resolvedBase, target: options.url };
	}
	throw new Error('Either --dist or --url must be provided.');
}

function buildReport(
	options: SmokeOptions,
	ctx: TargetContext,
	state: CrawlState,
	durationMs: number,
): SiteSmokeReport {
	const latencies = state.timings.map((entry) => entry.ms);
	const p50Ms = percentileMs(latencies, 0.5);
	const p95Ms = percentileMs(latencies, 0.95);
	if (options.maxP95Ms !== undefined && p95Ms > options.maxP95Ms) {
		state.findings.push({
			kind: 'budget',
			url: ctx.target,
			message: `p95 latency ${p95Ms} ms exceeded budget ${options.maxP95Ms} ms`,
		});
	}
	const repoRoot = options.repoRoot ?? resolve(import.meta.dirname, '../../..');
	const gitHints =
		options.gitHints && state.findings.length > 0
			? collectGitHints(state.findings, ctx.base, repoRoot, options.runGit)
			: [];
	const reproCommand =
		options.reproCommand ??
		(options.dist
			? `node scripts/docs/smoke-site.ts --dist ${options.dist} --base ${ctx.base}`
			: `node scripts/docs/smoke-site.ts --url ${options.url ?? ''}`);
	return {
		ok: state.findings.length === 0,
		target: ctx.target,
		base: ctx.base,
		checkedPages: state.timings.filter((e) => e.kind === 'page').length,
		checkedAssets: state.timings.filter((e) => e.kind === 'asset').length,
		p50Ms,
		p95Ms,
		maxBytes: findLargestPayload(state.timings),
		durationMs,
		findings: state.findings,
		gitHints,
		reproCommand,
	};
}

/** Run pre-release (--dist) or post-deploy (--url) HTTP/HTML smoke checks on the Lore docs site. */
export async function runSiteSmoke(options: SmokeOptions): Promise<SiteSmokeReport> {
	const started = performance.now();
	const findings: SmokeFinding[] = [];
	const ctx = await prepareTarget(options, findings);
	const state: CrawlState = {
		origin: ctx.origin,
		base: ctx.base,
		timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
		maxPages: options.maxPages ?? DEFAULT_MAX_PAGES,
		maxAssets: options.maxAssets ?? DEFAULT_MAX_ASSETS,
		pageQueue: [],
		visitedPages: new Set<string>(),
		pageIds: new Map<string, ReadonlySet<string>>(),
		pendingFragments: [],
		assets: new Map<string, { readonly kind: AssetKind; readonly referrer: string }>(),
		timings: [],
		findings,
	};
	if (ctx.abortEarly) {
		return buildReport(options, ctx, state, Math.round(performance.now() - started));
	}

	for (const route of options.entryRoutes ?? DEFAULT_ENTRY_ROUTES) {
		const url = joinBaseRoute(ctx.origin, ctx.base, route);
		if (!state.visitedPages.has(url)) {
			state.visitedPages.add(url);
			state.pageQueue.push({ url });
		}
	}
	try {
		await crawlPages(state);
		verifyCrossPageFragments(state);
		await verifyAssets(state);
	} finally {
		if (ctx.closeServer) await ctx.closeServer();
	}
	return buildReport(options, ctx, state, Math.round(performance.now() - started));
}
