import {
	isReleaseTag,
	newestFirst,
	snapshotBase,
} from '../../../scripts/docs/snapshots/versions.ts';
import { withBase } from './paths.ts';

// A schema 1 index contains at most 256 records, each under 225 bytes.
const MAX_VERSIONS = 256;
const MAX_INDEX_BYTES = 64 * 1024;
const TIMEOUT_MS = 4000;

export interface VersionNavigation {
	readonly base: string;
	readonly current: string;
	readonly latest: string;
	readonly versions: readonly string[];
}

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validEntry(entry: unknown): entry is { version: string } {
	return (
		record(entry) &&
		(entry.version === 'next' || isReleaseTag(entry.version)) &&
		typeof entry.commit === 'string' &&
		/^[a-f0-9]{40}$/.test(entry.commit) &&
		!/^0+$/.test(entry.commit) &&
		typeof entry.sha256 === 'string' &&
		/^[a-f0-9]{64}$/.test(entry.sha256)
	);
}

/** Only offer versions in a consistent index for this build and deployment base. */
function navigation(value: unknown, base: string, current: string): VersionNavigation | null {
	if (!record(value) || value.schema !== 1 || value.base !== base) return null;
	const { latest, versions } = value;
	if (!isReleaseTag(latest) || !Array.isArray(versions) || versions.length > MAX_VERSIONS) {
		return null;
	}
	const names: string[] = [];
	for (const entry of versions) {
		if (!validEntry(entry)) return null;
		const previous = names.at(-1);
		if (previous && newestFirst(previous, entry.version) >= 0) return null;
		names.push(entry.version);
	}
	if (latest !== names[0] || !names.includes(current)) return null;
	return { base, current, latest, versions: names };
}

async function readIndex(response: Response): Promise<unknown> {
	if (!response.ok || !response.body) return null;
	const reader = response.body.getReader();
	const data = new Uint8Array(MAX_INDEX_BYTES);
	let size = 0;
	while (true) {
		const chunk = await reader.read();
		if (chunk.done) break;
		if (size + chunk.value.length > data.length) {
			await reader.cancel();
			return null;
		}
		data.set(chunk.value, size);
		size += chunk.value.length;
	}
	return JSON.parse(new TextDecoder().decode(data.subarray(0, size)));
}

function request(method: 'GET' | 'HEAD'): RequestInit {
	return {
		method,
		mode: 'same-origin',
		redirect: 'error',
		cache: 'no-cache',
		signal: AbortSignal.timeout(TIMEOUT_MS),
	};
}

/** A standalone build has no shared index. Leave its server-rendered badge in place. */
export async function loadNavigation(
	mount: string,
	current: string | undefined,
	fetcher = fetch,
): Promise<VersionNavigation | null> {
	if (!current || !mount.endsWith(`/${current}`)) return null;
	const base = mount.slice(0, -current.length - 1) || '/';
	try {
		if (snapshotBase(base, current) !== mount) return null;
		const response = await fetcher(withBase('versions.json', base), request('GET'));
		return navigation(await readIndex(response), base, current);
	} catch {
		return null;
	}
}

/** A cached root alias may outlast its release's time as latest. */
function relativePage({ base, current }: VersionNavigation, pathname: string): string | null {
	const prefix = `${snapshotBase(base, current)}/`;
	const root = withBase('/', base);
	let page: string;
	if (pathname.startsWith(prefix)) page = pathname.slice(prefix.length);
	else if (current !== 'next' && pathname.startsWith(root)) page = pathname.slice(root.length);
	else return null;

	page = page.replace(/(^|\/)index\.html$/, '$1');
	if (!/^(?:[\w-][\w.-]*\/)*$/.test(page)) return null;
	const first = page.split('/', 1)[0];
	return first === 'next' || isReleaseTag(first) ? null : page;
}

/** Only a confirmed missing page warrants falling back to the selected version's index. */
export async function switchDestination(
	nav: VersionNavigation,
	target: string,
	location: Pick<URL, 'pathname' | 'hash'>,
	fetcher = fetch,
): Promise<string | null> {
	if (target === nav.current || !nav.versions.includes(target)) return null;
	const root = `${snapshotBase(nav.base, target)}/`;
	const page = relativePage(nav, location.pathname);
	if (page === null) return root;
	if (!page) return `${root}${location.hash}`;
	const url = `${root}${page}`;
	try {
		const response = await fetcher(url, request('HEAD'));
		if (response.status === 404 || response.status === 410) return root;
		return response.ok ? `${url}${location.hash}` : null;
	} catch {
		return null;
	}
}
