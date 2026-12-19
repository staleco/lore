export type SmokeFormat = 'text' | 'markdown' | 'json';

export type FindingKind = 'http' | 'asset' | 'subpath' | 'dom' | 'anchor' | 'hygiene' | 'budget';

export type AssetKind = 'script' | 'stylesheet' | 'image' | 'icon';

export interface SmokeFinding {
	readonly kind: FindingKind;
	readonly url: string;
	readonly message: string;
	readonly referrer?: string;
	readonly status?: number;
	readonly detail?: string;
}

export interface TimingEntry {
	readonly url: string;
	readonly kind: 'page' | 'asset';
	readonly status: number;
	readonly ms: number;
	readonly bytes: number;
}

export interface GitHint {
	readonly path: string;
	readonly commits: readonly string[];
}

export interface PayloadPeak {
	readonly url: string;
	readonly bytes: number;
}

export type GitRunner = (args: readonly string[], cwd: string) => string | null;

export interface SmokeOptions {
	readonly dist?: string;
	readonly base?: string;
	readonly url?: string;
	readonly timeoutMs?: number;
	readonly maxPages?: number;
	readonly maxAssets?: number;
	readonly maxP95Ms?: number;
	readonly gitHints?: boolean;
	readonly repoRoot?: string;
	readonly entryRoutes?: readonly string[];
	readonly runGit?: GitRunner;
	readonly reproCommand?: string;
}

export interface SiteSmokeReport {
	readonly ok: boolean;
	readonly target: string;
	readonly base: string;
	readonly checkedPages: number;
	readonly checkedAssets: number;
	readonly p50Ms: number;
	readonly p95Ms: number;
	readonly maxBytes: PayloadPeak | null;
	readonly durationMs: number;
	readonly findings: readonly SmokeFinding[];
	readonly gitHints: readonly GitHint[];
	readonly reproCommand: string;
}

export const DEFAULT_ENTRY_ROUTES: readonly string[] = [
	'/',
	'/getting-started/',
	'/cli/',
	'/mcp/',
	'/clients/',
	'/docs/',
];

export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_PAGES = 200;
export const DEFAULT_MAX_ASSETS = 200;
