import {
	freshOutput,
	localPath,
	MAX_SITE_BYTES,
	MAX_SITE_FILES,
	readBytes,
	writeNew,
} from './files.ts';
import {
	identity,
	isRecord,
	MAX_METADATA_BYTES,
	metadataBytes,
	parseMetadata,
	type Snapshot,
} from './manifest.ts';
import { snapshotHeader, verifySnapshot } from './verify.ts';
import { isReleaseTag, newestFirst } from './versions.ts';

export const MAX_SNAPSHOTS = 256;
export const PREVIEW_PATHS = 'next/paths.json';

export interface AssemblyOptions {
	readonly snapshots: readonly string[];
	readonly output: string;
	/** null is an explicit first deployment, never a fallback for an unreadable index. */
	readonly previous: string | null;
}

export interface VersionIndex {
	readonly schema: 1;
	readonly base: string;
	readonly latest: string;
	readonly versions: readonly Omit<Snapshot, 'base'>[];
}

function checkCount(count: number): void {
	if (count < 1 || count > MAX_SNAPSHOTS) {
		throw new Error(`Expected between 1 and ${MAX_SNAPSHOTS} snapshots.`);
	}
}

function versionIndex(snapshots: readonly Snapshot[]): VersionIndex {
	const sorted = [...snapshots].sort((a, b) => newestFirst(a.version, b.version));
	const latest = sorted[0];
	if (!latest || latest.version === 'next') throw new Error('A release snapshot is required.');
	const versions = sorted.map(({ base, version, commit, sha256 }, i) => {
		if (base !== latest.base) throw new Error('Mixed documentation bases.');
		if (version === sorted[i - 1]?.version) throw new Error('Duplicate snapshot version.');
		return { version, commit, sha256 };
	});
	return { schema: 1, base: latest.base, latest: latest.version, versions };
}

/** Accept only a complete, canonical index from the last successful deployment. */
export function readPrevious(path: string): VersionIndex {
	const bytes = readBytes(localPath(path), MAX_METADATA_BYTES);
	const { versions, base } = parseMetadata(bytes);
	if (!Array.isArray(versions)) throw new Error('Invalid previous version list.');
	checkCount(versions.length);
	const snapshots = versions.map((item: unknown) => {
		if (!isRecord(item) || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
			throw new Error('Invalid previous snapshot record.');
		}
		return { ...identity({ ...item, base }), sha256: item.sha256 };
	});
	const previous = versionIndex(snapshots);
	if (!bytes.equals(metadataBytes(previous))) throw new Error('Invalid previous version index.');
	return previous;
}

function checkHistory(previous: VersionIndex, candidate: VersionIndex): void {
	if (previous.base !== candidate.base) throw new Error('Cannot change the published base.');
	const versions = new Map(candidate.versions.map((entry) => [entry.version, entry]));
	for (const prior of previous.versions) {
		const current = versions.get(prior.version);
		if (!current) throw new Error(`Missing published snapshot: ${prior.version}.`);
		if (prior.version === 'next') continue;
		if (current.commit !== prior.commit || current.sha256 !== prior.sha256) {
			throw new Error(`Cannot replace published snapshot: ${prior.version}.`);
		}
	}
}

function siteWriter(root: string) {
	let remainingFiles = MAX_SITE_FILES;
	let remainingBytes = MAX_SITE_BYTES;
	return (path: string, bytes: Buffer) => {
		remainingBytes -= bytes.length;
		if (--remainingFiles < 0 || remainingBytes < 0) {
			throw new Error('Assembled site exceeds its size or file budget.');
		}
		writeNew(root, path, bytes);
	};
}

/** Root HTML aliases preserve deep links and fragments. Assets stay in the release directory. */
function stageSite(
	root: string,
	sources: ReadonlyMap<string, Snapshot>,
	index: VersionIndex,
): void {
	const write = siteWriter(root);
	const preview: string[] = [];
	for (const [directory, { version, sha256 }] of sources) {
		verifySnapshot(directory, sha256, (path, bytes) => {
			write(`${version}/${path}`, bytes);
			if (version === 'next') preview.push(path);
			if (version !== index.latest || !path.endsWith('.html')) return;
			const first = path.split('/', 1)[0];
			if (first === 'next' || isReleaseTag(first)) throw new Error('Reserved root route.');
			write(path, bytes);
		});
	}
	if (preview.length) write(PREVIEW_PATHS, metadataBytes(preview));
	write('.nojekyll', Buffer.alloc(0));
	write('versions.json', metadataBytes(index));
}

/** Stage a complete replacement artifact, leaving inputs and the last deployment untouched. */
export function assembleSite(options: AssemblyOptions): VersionIndex {
	checkCount(options.snapshots.length);
	const paths = options.snapshots.map(localPath);
	const sources = new Map(paths.map((path) => [path, snapshotHeader(path)]));
	if (sources.size !== paths.length) throw new Error('Duplicate snapshot path.');
	const index = versionIndex([...sources.values()]);
	if (options.previous !== null) checkHistory(readPrevious(options.previous), index);
	return freshOutput(options.output, paths, (root) => {
		stageSite(root, sources, index);
		return index;
	});
}
