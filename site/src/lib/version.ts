import siteManifest from '../../package.json' with { type: 'json' };

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Format the header release badge from a semver string. */
export function formatReleaseBadge(version: string): string {
	const match = SEMVER.exec(version.trim());
	if (!match) return `v${version.trim()}`;
	const major = Number(match[1]);
	const minor = Number(match[2]);
	const patch = Number(match[3]);
	if (major === 0 && minor === 0 && patch === 0) {
		return 'Unreleased · v0.0.0';
	}
	if (major === 0) {
		return `Pre-1.0 · v${version.trim()}`;
	}
	return `v${version.trim()}`;
}

export const LORE_VERSION: string = siteManifest.version;
export const LORE_VERSION_TAG = `v${LORE_VERSION}`;
export const LORE_RELEASE_BADGE: string = formatReleaseBadge(LORE_VERSION);
