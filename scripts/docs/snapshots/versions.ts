import { withBase } from '../../../site/src/lib/paths.ts';

const RELEASE_TAG = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

/** The unreleased baseline and prereleases are never published as stable snapshots. */
export function isReleaseTag(value: unknown): value is string {
	return (
		typeof value === 'string' && value.length <= 64 && RELEASE_TAG.test(value) && value !== 'v0.0.0'
	);
}

/** A parent URL path, never a filesystem path or a URL with an origin. */
export function siteBase(raw = '/'): string {
	const base = `/${raw.trim().replace(/^\/+|\/+$/g, '')}`;
	if (base.length > 200 || (base !== '/' && !/^(?:\/[\w-][\w.-]*)+$/.test(base))) {
		throw new Error('Invalid documentation base path.');
	}
	return base;
}

/** Keep preview and release mounts identical in Astro and in the assembled site. */
export function snapshotBase(base: string, version: string): string {
	if (version !== 'next' && !isReleaseTag(version)) {
		throw new Error('LORE_DOCS_VERSION must be next or a release tag vX.Y.Z (excluding v0.0.0).');
	}
	return withBase(version, siteBase(base));
}

/** Compare validated, canonical tags numerically without rounding large version components. */
export function newestFirst(left: string, right: string): number {
	if (left === right) return 0;
	if (left === 'next') return 1;
	if (right === 'next') return -1;
	const a = left.slice(1).split('.');
	const b = right.slice(1).split('.');
	for (const [i, part] of a.entries()) {
		const other = b[i] ?? '';
		if (part !== other) return other.length - part.length || (part < other ? 1 : -1);
	}
	return 0;
}
