import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { withBase } from '../../../site/src/lib/paths.ts';
import { inspectHtml } from '../siteSmoke/html.ts';
import { PREVIEW_PATHS, readPrevious } from '../snapshots/assemble.ts';
import {
	localPath,
	MAX_ENTRIES,
	MAX_FILE_BYTES,
	MAX_FILES,
	MAX_SNAPSHOT_BYTES,
	payloadSegments,
	writeNew,
} from '../snapshots/files.ts';
import { MAX_METADATA_BYTES } from '../snapshots/manifest.ts';
import { boundedBody } from './github.ts';

/** The public site is a separate origin. Never send repository credentials or follow redirects. */
export function siteReader(root: URL, request = fetch) {
	return (path: string) =>
		request(new URL(path, root), {
			redirect: 'error',
			cache: 'no-store',
			signal: AbortSignal.timeout(10_000),
		});
}

type Site = ReturnType<typeof siteReader>;

/** Recognize the original Astro homepage only at the configured mount. */
function legacyHome(html: string, base: string): boolean {
	const page = inspectHtml(html);
	const scripts = page.assets.filter((asset) => asset.kind === 'script');
	return (
		page.title === 'Lore — Local-first developer knowledge platform' &&
		scripts.length === 1 &&
		scripts[0]?.raw === withBase('site.js', base) &&
		page.anchors.includes(withBase('cli/', base)) &&
		page.anchors.includes(withBase('docs/', base)) &&
		!page.ids.has('version-selector') &&
		!html.includes('versions.json')
	);
}

async function checkFirstRoot(root: Response, base: string): Promise<void> {
	const type = root.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
	if (root.status === 200 && type === 'text/html') {
		const bytes = await boundedBody(root, MAX_METADATA_BYTES);
		if (legacyHome(bytes.toString('utf8'), base)) return;
	} else {
		await root.body?.cancel();
		if (root.status === 404) return;
	}
	throw new Error(`Missing versions.json and unexpected documentation root (HTTP ${root.status}).`);
}

/** An empty or legacy site still requires independent version and tag checks in the plan. */
export async function liveHistory(site: Site, work: string, base: string) {
	const response = await site('versions.json');
	if (response.status === 404) {
		await response.body?.cancel();
		await checkFirstRoot(await site(''), base);
		return { previous: null, live: null };
	}
	writeNew(localPath(work), 'previous.json', await boundedBody(response, MAX_METADATA_BYTES));
	const previous = join(work, 'previous.json');
	return { previous, live: readPrevious(previous) };
}

/** The list locates public files only. Check the rebuilt inventory against the live index. */
function previewPaths(bytes: Buffer): string[] {
	const paths: unknown = JSON.parse(bytes.toString('utf8'));
	if (!Array.isArray(paths) || !paths.length || paths.length > MAX_FILES) {
		throw new Error('Invalid preview file list.');
	}
	const directories = new Set<string>();
	return paths.map((path: unknown, index) => {
		if (typeof path !== 'string' || (index && path <= paths[index - 1])) {
			throw new Error('Expected sorted, unique preview paths.');
		}
		const parts = payloadSegments(path);
		for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join('/'));
		if (directories.size + paths.length > MAX_ENTRIES) throw new Error('Too many preview entries.');
		return path;
	});
}

export async function restorePreview(site: Site, work: string, budget: number): Promise<string> {
	const paths = previewPaths(await boundedBody(await site(PREVIEW_PATHS), MAX_METADATA_BYTES));
	const dist = localPath(join(work, 'preview-dist'));
	mkdirSync(dist, { mode: 0o700 });
	let remaining = Math.min(budget, MAX_SNAPSHOT_BYTES);
	for (const path of paths) {
		const route = `next/${path}`.replace(/\/index\.html$/, '/');
		const bytes = await boundedBody(await site(route), Math.min(remaining, MAX_FILE_BYTES));
		remaining -= bytes.length;
		writeNew(dist, path, bytes);
	}
	return dist;
}
