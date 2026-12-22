import config from '../../../cloudflare.config.ts';
import { MAX_SNAPSHOTS, type VersionIndex } from '../snapshots/assemble.ts';
import { DOCS_LIBRARY_PATH, documentationBase } from '../snapshots/provenance.ts';
import { isReleaseTag, newestFirst } from '../snapshots/versions.ts';

export interface Request {
	readonly tag: string;
	readonly base: string;
	readonly refresh: boolean;
	readonly publish: boolean;
	readonly expectedIndex?: string;
}

function flag(value: string | undefined): boolean {
	if (value !== 'true' && value !== 'false') throw new Error('Invalid dispatch flag.');
	return value === 'true';
}

/** Never verify history or generate release links against a different host than the Worker. */
export function cloudflareBase(url: string | undefined): string {
	const library = `https://${config.worker.domains[0]}${DOCS_LIBRARY_PATH}`;
	if (url !== library) throw new Error(`Set LORE_DOCS_URL to ${library}.`);
	return documentationBase(url);
}

export function publicationRequest(env: NodeJS.ProcessEnv): Request {
	const { DOCS_TAG: tag, ASTRO_BASE: base } = env;
	if (env.GITHUB_REF !== 'refs/heads/main' || !isReleaseTag(tag)) {
		throw new Error('Dispatch from main with a stable tag.');
	}
	if (base !== cloudflareBase(env.DOCS_URL)) throw new Error('Expected the Worker root base.');
	const publish = !flag(env.DRY_RUN);
	if (publish && env.GITHUB_RUN_ATTEMPT !== '1') {
		throw new Error('Live publication requires a fresh dispatch.');
	}
	const refresh = flag(env.REFRESH_PREVIEW);
	const expectedIndex = env.EXPECTED_INDEX;
	if (!expectedIndex) return { tag, base, refresh, publish };
	if (refresh || !/^[a-f0-9]{64}$/.test(expectedIndex)) {
		throw new Error('Expected a verified release index without preview refresh.');
	}
	return { tag, base, refresh, publish, expectedIndex };
}

/** Both an empty site and a legacy homepage must precede all versioned releases. */
function firstPublication(tag: string, tags: ReadonlySet<string>, previousRelease?: string) {
	if (previousRelease !== undefined && previousRelease !== 'v0.0.0') {
		throw new Error('Live documentation is missing for the previous release.');
	}
	const preflight = previousRelease !== undefined;
	if (!preflight && !tags.has(tag)) throw new Error('Requested release tag is missing.');
	if (tags.size !== (preflight ? 0 : 1)) {
		throw new Error('Stable tags and missing version history disagree. Recover the live index.');
	}
	return { releases: [tag], preview: undefined };
}

/** Only the selected tag may be absent from the live stable history. */
export function planPublication(
	request: Request,
	tags: ReadonlySet<string>,
	live: VersionIndex | null,
	previousRelease?: string,
) {
	const { tag, base, refresh } = request;
	if (!isReleaseTag(tag) || (live && live.base !== base)) {
		throw new Error('Publication tag or base mismatch.');
	}
	if (!live) return firstPublication(tag, tags, previousRelease);
	if (previousRelease !== undefined) {
		if (
			previousRelease !== live.latest ||
			newestFirst(tag, previousRelease) >= 0 ||
			tags.has(tag)
		) {
			throw new Error('Resolve missing documentation or a version mismatch before releasing.');
		}
	} else if (!tags.has(tag)) {
		throw new Error('Requested release tag is missing.');
	}

	const { versions } = live;
	const stable = new Set(versions.filter((v) => v.version !== 'next').map((v) => v.version));
	if (previousRelease === undefined) stable.add(tag);
	if (stable.size !== tags.size || [...stable].some((version) => !tags.has(version))) {
		throw new Error('Stable tags and live documentation disagree. Recover the missing release.');
	}
	stable.add(tag);
	const preview = versions.find((item) => item.version === 'next');
	if (stable.size + Number(Boolean(preview || refresh)) > MAX_SNAPSHOTS) {
		throw new Error('Too many releases to publish.');
	}
	return { releases: [...stable], preview: preview && { ...preview, base } };
}
