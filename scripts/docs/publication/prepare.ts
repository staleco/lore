import { join } from 'node:path';
import { runSiteSmoke } from '../siteSmoke/runner.ts';
import { MAX_ARCHIVE, packSnapshot, unpackSnapshot } from '../snapshots/archive.ts';
import { assembleSite, type VersionIndex } from '../snapshots/assemble.ts';
import { createSnapshot } from '../snapshots/create.ts';
import { MAX_FILES, MAX_SITE_BYTES, readBytes } from '../snapshots/files.ts';
import { metadataBytes, sha256, type Snapshot } from '../snapshots/manifest.ts';
import { snapshotBase } from '../snapshots/versions.ts';
import { type Plan, planPublication, type Request, stageCheckpoint } from './state.ts';

interface Options {
	readonly request: Request;
	readonly state: string;
	readonly work: string;
	readonly candidate: Snapshot;
	readonly previewBuild?: { dist: string; commit: string };
	readonly download: (version: string) => Promise<Buffer>;
	readonly smoke: (dist: string, base: string) => Promise<void>;
}

/** Exercise the real assembly path before the candidate exists on GitHub. */
export function preflightRelease(
	options: Omit<Options, 'request' | 'previewBuild'>,
	archive: Buffer,
	previousRelease: string,
): Promise<VersionIndex> {
	const { version: tag, base } = options.candidate;
	return preparePublication({
		...options,
		request: { tag, base, refresh: false, publish: false, previousRelease },
		download: async (version) => (version === tag ? archive : options.download(version)),
	});
}

/** Crawl each mount separately so the root crawl's page budget cannot skip historical sites. */
export async function smokeMount(dist: string, base: string): Promise<void> {
	// At the parent mount, unversioned aliases also link into the latest snapshot.
	const report = await runSiteSmoke({ dist, base, maxPages: 2 * MAX_FILES, maxAssets: MAX_FILES });
	if (!report.ok) {
		const first = report.findings[0];
		throw new Error(`Smoke failed at ${base}: ${first?.kind} (${report.findings.length} issues).`);
	}
	process.stdout.write(
		`Checked ${base}: ${report.checkedPages} pages, ${report.checkedAssets} assets.\n`,
	);
}

function preparePreview(options: Options, plan: Plan, budget: number): Buffer | undefined {
	const { request, previewBuild, work } = options;
	const output = join(work, 'next');
	if (request.refresh) {
		if (!previewBuild) throw new Error('Missing reviewed preview build.');
		const snapshot = createSnapshot({
			...previewBuild,
			base: request.base,
			version: 'next',
			output,
		});
		return packSnapshot(output, snapshot.sha256);
	}
	if (!plan.preview) return;
	const archive = readBytes(plan.preview.path, MAX_ARCHIVE);
	unpackSnapshot(archive, plan.preview.snapshot, output, budget);
	return archive;
}

async function verifySite(options: Options, index: VersionIndex, pages: string) {
	const { base } = index;
	await options.smoke(pages, base);
	for (const { version } of index.versions) {
		await options.smoke(join(pages, version), snapshotBase(base, version));
	}
}

/** Work is a fresh private runner directory. Failures never touch live or pending state. */
export async function preparePublication(options: Options): Promise<VersionIndex> {
	const { state, request, candidate, work, download } = options;
	const plan = planPublication(state, request, candidate);
	const snapshots: string[] = [];
	let budget = MAX_SITE_BYTES;
	for (const release of plan.releases) {
		const output = join(work, release.version);
		budget -= unpackSnapshot(await download(release.version), release, output, budget);
		snapshots.push(output);
	}
	const preview = preparePreview(options, plan, budget);
	if (preview) snapshots.push(join(work, 'next'));
	const pages = join(work, 'pages');
	const index = assembleSite({ snapshots, previous: plan.previous, output: pages });
	if (
		request.expectedIndex &&
		(request.tag !== index.latest || sha256(metadataBytes(index)) !== request.expectedIndex)
	) {
		throw new Error('Publication differs from the pre-release check.');
	}
	if (plan.pending && !metadataBytes(index).equals(metadataBytes(plan.pending))) {
		throw new Error('Retry does not reproduce the pending index.');
	}
	await verifySite(options, index, pages);
	if (request.publish) stageCheckpoint(join(work, 'checkpoint'), request.tag, index, preview);
	return index;
}
