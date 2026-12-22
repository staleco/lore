import { identity, isRecord, type Snapshot } from './manifest.ts';
import { isReleaseTag, siteBase, snapshotBase } from './versions.ts';

export const DOCS_LIBRARY_PATH = '/docs';

export interface ReleaseProof extends Snapshot {
	readonly archive: string;
}

export function releaseAsset(version: string): string {
	if (!isReleaseTag(version)) throw new Error('Expected a stable documentation tag.');
	return `lore-docs-${version}.tar.gz`;
}

/** The public library is a route within the site. Older URLs name the deployment base itself. */
export function documentationBase(raw: string): string {
	const url = new URL(raw);
	if (
		url.protocol !== 'https:' ||
		raw !== `${url.origin}${url.pathname}` ||
		![DOCS_LIBRARY_PATH, '/', '/lore/', '/lore'].includes(url.pathname)
	) {
		throw new Error('Expected a canonical HTTPS documentation URL.');
	}
	return url.pathname === DOCS_LIBRARY_PATH ? '/' : siteBase(url.pathname);
}

/** Release notes always point to the immutable snapshot, independent of the library route. */
export function documentationUrl(raw: string, version: string): URL {
	if (!isReleaseTag(version)) throw new Error('Expected a stable documentation tag.');
	return new URL(`${snapshotBase(documentationBase(raw), version)}/`, raw);
}

/** These pins live in the protected annotated tag, independently of mutable release assets. */
export function annotation(proof: ReleaseProof): string {
	identity(proof);
	if (!isReleaseTag(proof.version) || ![proof.sha256, proof.archive].every(isDigest)) {
		throw new Error('Invalid documentation release proof.');
	}
	return [
		`Release ${proof.version}`,
		'',
		`Lore-Docs-Commit: ${proof.commit}`,
		`Lore-Docs-Manifest: ${proof.sha256}`,
		`Lore-Docs-Archive: ${proof.archive}`,
	].join('\n');
}

function isDigest(value: string): boolean {
	return /^[a-f0-9]{64}$/.test(value);
}

/** Check the direct tag target, not the dispatch SHA or GitHub's target_commitish. */
export function releaseProof(tag: unknown, version: string, base: string): ReleaseProof {
	if (
		!isRecord(tag) ||
		tag.tag !== version ||
		typeof tag.message !== 'string' ||
		!isRecord(tag.object) ||
		tag.object.type !== 'commit'
	) {
		throw new Error('Expected an annotated release tag pointing to a commit.');
	}
	const message = tag.message.trimEnd();
	const lines = message.split('\n');
	const proof = {
		...identity({ version, base, commit: tag.object.sha }),
		sha256: lines[3]?.slice('Lore-Docs-Manifest: '.length) ?? '',
		archive: lines[4]?.slice('Lore-Docs-Archive: '.length) ?? '',
	};
	if (message !== annotation(proof)) throw new Error('Tag does not match the tested commit.');
	return proof;
}

export function checkPackage(manifest: unknown, version: string): void {
	if (!isRecord(manifest) || manifest.private !== true || manifest.version !== version.slice(1)) {
		throw new Error('Tag and private package version must match.');
	}
}
