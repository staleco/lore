import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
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

/** Pages is a separate origin. Never send repository credentials or follow redirects. */
export function siteReader(root: URL, request = fetch) {
	return (path: string) =>
		request(new URL(path, root), {
			redirect: 'error',
			cache: 'no-store',
			signal: AbortSignal.timeout(10_000),
		});
}

type Site = ReturnType<typeof siteReader>;

/** A 404 is only a potential first site. The tag inventory must independently agree. */
export async function liveHistory(site: Site, work: string) {
	const response = await site('versions.json');
	if (response.status === 404) {
		await response.body?.cancel();
		const root = await site('');
		await root.body?.cancel();
		if (root.status !== 404) throw new Error('Missing versions.json at the configured site.');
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
