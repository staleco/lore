import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_ARCHIVE } from '../snapshots/archive.ts';
import { MAX_SNAPSHOTS, readPrevious, type VersionIndex } from '../snapshots/assemble.ts';
import { entries, freshOutput, localPath, readBytes, writeNew } from '../snapshots/files.ts';
import { metadataBytes, type Snapshot } from '../snapshots/manifest.ts';
import { isReleaseTag, newestFirst } from '../snapshots/versions.ts';

export interface Request {
	readonly tag: string;
	readonly base: string;
	readonly refresh: boolean;
	readonly publish: boolean;
	/** Only a pre-release check must advance from the exact last shipped version. */
	readonly previousRelease?: string;
	/** The reusable Pages workflow must reproduce the preflight result. */
	readonly expectedIndex?: string;
}

function flag(value: string | undefined): boolean {
	if (value !== 'true' && value !== 'false') throw new Error('Invalid dispatch flag.');
	return value === 'true';
}

export function publicationRequest(env: NodeJS.ProcessEnv): Request {
	const { DOCS_TAG: tag, ASTRO_BASE: base } = env;
	if (env.GITHUB_REF !== 'refs/heads/main' || !isReleaseTag(tag)) {
		throw new Error('Dispatch from main with a stable tag.');
	}
	if (base !== '/' && base !== '/lore') throw new Error('Choose / or /lore.');
	const publish = !flag(env.DRY_RUN);
	if (publish && (env.DOCS_READY !== 'true' || env.GITHUB_RUN_ATTEMPT !== '1')) {
		throw new Error('Live publication requires recovery approval and a fresh dispatch.');
	}
	const refresh = flag(env.REFRESH_PREVIEW);
	const expectedIndex = env.EXPECTED_INDEX;
	if (!expectedIndex) return { tag, base, refresh, publish };
	if (refresh || !/^[a-f0-9]{64}$/.test(expectedIndex)) {
		throw new Error('Expected a verified release index without preview refresh.');
	}
	return { tag, base, refresh, publish, expectedIndex };
}

interface Checkpoint {
	readonly tag: string;
	readonly index: VersionIndex;
	readonly directory: string;
}

function checkpoint(directory: string): Checkpoint {
	const names = entries(directory, 3);
	const index = readPrevious(join(directory, 'versions.json'));
	const tag = readBytes(join(directory, 'tag'), 64).toString('utf8');
	const preview = index.versions.some((item) => item.version === 'next');
	if (
		!isReleaseTag(tag) ||
		!index.versions.some((item) => item.version === tag) ||
		names.length !== (preview ? 3 : 2) ||
		names.includes('next.tar.gz') !== preview
	) {
		throw new Error('Incomplete publication checkpoint.');
	}
	return { tag, index, directory };
}

/** Only a provisioned, base-specific initial marker permits first publication. */
function published(directory: string, base: string): Checkpoint | null {
	const names = entries(directory, 3);
	if (!names.includes('initial')) return checkpoint(directory);
	const seed = readBytes(join(directory, 'initial'), 16);
	if (names.length !== 1 || !seed.equals(Buffer.from(`${base}\n`))) {
		throw new Error('Invalid initial publication state.');
	}
	return null;
}

export interface Plan {
	readonly previous: string | null;
	readonly pending: VersionIndex | undefined;
	readonly releases: readonly Snapshot[];
	readonly preview: { snapshot: Snapshot; path: string } | undefined;
}

function retainedReleases(source: Checkpoint | null, request: Request, candidate: Snapshot) {
	if (
		candidate.version !== request.tag ||
		candidate.base !== request.base ||
		(source && source.index.base !== request.base)
	) {
		throw new Error('Publication tag or base mismatch.');
	}
	const versions = source?.index.versions ?? [];
	const prior = versions.find((entry) => entry.version === request.tag);
	if (prior && (candidate.commit !== prior.commit || candidate.sha256 !== prior.sha256)) {
		throw new Error('Cannot replace a retained release.');
	}
	const releases = versions
		.filter((entry) => entry.version !== 'next' && entry.version !== request.tag)
		.map((entry) => ({ ...entry, base: request.base }));
	releases.push(candidate);
	return releases;
}

/** A pending deployment locks both tag and preview until that exact candidate succeeds. */
export function planPublication(state: string, request: Request, candidate: Snapshot): Plan {
	const root = localPath(state);
	if (!lstatSync(root).isDirectory()) throw new Error('Missing publication state.');
	const live = published(join(root, 'live'), request.base);
	const path = join(root, 'pending');
	const pending = lstatSync(path, { throwIfNoEntry: false }) ? checkpoint(path) : undefined;
	if (request.previousRelease !== undefined) {
		const previous = live?.index.latest ?? 'v0.0.0';
		if (
			pending ||
			request.previousRelease !== previous ||
			newestFirst(request.tag, previous) >= 0
		) {
			throw new Error('Resolve pending or missing documentation before advancing the release.');
		}
	}
	if (pending && (pending.tag !== request.tag || request.refresh)) {
		throw new Error('Retry the pending tag without refreshing the preview.');
	}
	const source = pending ?? live;
	const releases = retainedReleases(source, request, candidate);
	const preview = source?.index.versions.find((entry) => entry.version === 'next');
	if (releases.length + Number(Boolean(preview || request.refresh)) > MAX_SNAPSHOTS) {
		throw new Error('Too many releases to publish.');
	}
	return {
		previous: live ? join(live.directory, 'versions.json') : null,
		pending: pending?.index,
		releases,
		preview:
			source && preview && !request.refresh
				? {
						snapshot: { ...preview, base: request.base },
						path: join(source.directory, 'next.tar.gz'),
					}
				: undefined,
	};
}

/** Stage only checkpoint files for the separate writer job. Never edit the trusted checkout. */
export function stageCheckpoint(
	output: string,
	tag: string,
	index: VersionIndex,
	preview?: Buffer,
): void {
	freshOutput(output, [], (root) => {
		if (preview) {
			if (preview.length > MAX_ARCHIVE) throw new Error('Preview archive too large.');
			writeNew(root, 'next.tar.gz', preview);
		}
		writeNew(root, 'tag', Buffer.from(tag));
		writeNew(root, 'versions.json', metadataBytes(index));
		checkpoint(root);
	});
}
