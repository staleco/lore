import { spawnSync } from 'node:child_process';
import { PUBLIC_DOCS_ROOT } from '../../../site/src/lib/public-docs.ts';
import type { GitHint, GitRunner, PayloadPeak, SmokeFinding, TimingEntry } from './types.ts';

function defaultRunGit(args: readonly string[], cwd: string): string | null {
	const result = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 5_000 });
	if (result.error || result.status !== 0) return null;
	return result.stdout ?? '';
}

/** Compute an integer-rounded millisecond percentile from sorted timing samples. */
export function percentileMs(samples: readonly number[], ratio: number): number {
	if (samples.length === 0) return 0;
	const sorted = [...samples].sort((a, b) => a - b);
	const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
	return Math.round((sorted[index] ?? 0) * 100) / 100;
}

/** Return the largest payload entry observed across page and asset requests. */
export function findLargestPayload(timings: readonly TimingEntry[]): PayloadPeak | null {
	let peak: PayloadPeak | null = null;
	for (const entry of timings) {
		if (!peak || entry.bytes > peak.bytes) {
			peak = { url: entry.url, bytes: entry.bytes };
		}
	}
	return peak;
}

/** Map a failing site URL path (relative to base) to likely repository source paths. */
export function candidateSourcePaths(rawUrl: string, base: string): string[] {
	let pathname: string;
	try {
		pathname = new URL(rawUrl, 'http://127.0.0.1').pathname;
	} catch {
		return [];
	}

	let route = pathname;
	if (base !== '/' && (route === base || route.startsWith(`${base}/`))) {
		route = route.slice(base.length) || '/';
	}
	const trimmed = route.replace(/^\/+|\/+$/g, '');

	if (!trimmed) return ['site/src/pages/index.astro', 'site/src/layouts/BaseLayout.astro'];
	if (trimmed === 'site.js') return ['site/public/site.js'];
	if (trimmed.startsWith('_astro/')) {
		return ['site/src/styles/global.css', 'site/src/layouts/BaseLayout.astro'];
	}
	if (trimmed === 'docs')
		return ['site/src/pages/docs/index.astro', `${PUBLIC_DOCS_ROOT}/README.md`];
	if (trimmed.startsWith('docs/')) {
		const source = `${PUBLIC_DOCS_ROOT}/${trimmed.slice('docs/'.length)}`;
		return [`${source}.md`, `${source}/README.md`, 'site/src/pages/docs/[...slug].astro'];
	}
	if (['getting-started', 'cli', 'mcp', 'clients'].includes(trimmed)) {
		return [`site/src/pages/${trimmed}.astro`, 'site/src/layouts/DocsLayout.astro'];
	}
	return ['site/src'];
}

/** Collect recent read-only git commit hints for source files related to smoke findings. */
export function collectGitHints(
	findings: readonly SmokeFinding[],
	base: string,
	repoRoot: string,
	runGit: GitRunner = defaultRunGit,
): GitHint[] {
	const paths = new Set<string>();
	for (const finding of findings) {
		for (const path of candidateSourcePaths(finding.url, base)) {
			paths.add(path);
		}
		if (finding.referrer) {
			for (const path of candidateSourcePaths(finding.referrer, base)) {
				paths.add(path);
			}
		}
	}

	const hints: GitHint[] = [];
	for (const path of [...paths].slice(0, 8)) {
		const output = runGit(['log', '-n', '3', '--format=%h %an: %s', '--', path], repoRoot);
		if (!output) continue;
		const commits = output
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line.length > 0);
		if (commits.length > 0) {
			hints.push({ path, commits });
		}
	}
	return hints;
}
