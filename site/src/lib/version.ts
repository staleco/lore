import rootManifest from '../../../package.json' with { type: 'json' };
import { siteBase, snapshotBase } from '../../../scripts/docs/snapshots/versions.ts';
import siteManifest from '../../package.json' with { type: 'json' };

export interface DocsBuild {
	readonly base: string;
	readonly label: string;
	readonly sourceRef: string;
}

interface BuildInputs {
	readonly base?: string | undefined;
	readonly target?: string | undefined;
	readonly version: string;
	readonly siteVersion: string;
}

/** Only an explicit release tag can select release documentation. */
export function resolveDocsBuild({ base, target, version, siteVersion }: BuildInputs): DocsBuild {
	const prefix = siteBase(base);
	const mount = target === undefined ? prefix : snapshotBase(prefix, target);
	if (target === undefined || target === 'next') {
		return {
			base: mount,
			label: 'Next · Unreleased',
			sourceRef: 'main',
		};
	}
	if (target !== `v${version}` || version !== siteVersion) {
		throw new Error('Release tag must match both root and site package.json versions.');
	}
	return {
		base: mount,
		label: target.startsWith('v0.') ? `Pre-1.0 · ${target}` : target,
		sourceRef: target,
	};
}

/** Pin archived instructions to their release. A preview has no published version of its own. */
export function npmInstallTarget(build: DocsBuild): string {
	return build.sourceRef === 'main'
		? rootManifest.name
		: `${rootManifest.name}@${build.sourceRef.slice(1)}`;
}

// CLI and MCP examples report the software version, even in a development build.
export const LORE_VERSION: string = rootManifest.version;
export const PNPM_VERSION = rootManifest.packageManager.replace(/^pnpm@/, '');
export const DOCS_TARGET = process.env.LORE_DOCS_VERSION;
export const DOCS_BUILD = resolveDocsBuild({
	base: process.env.ASTRO_BASE,
	target: DOCS_TARGET,
	version: LORE_VERSION,
	siteVersion: siteManifest.version,
});
