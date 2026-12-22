import { join } from 'node:path';
import { runSiteSmoke } from '../siteSmoke/runner.ts';
import { unpackSnapshot } from '../snapshots/archive.ts';
import { assembleSite, type VersionIndex } from '../snapshots/assemble.ts';
import { createSnapshot } from '../snapshots/create.ts';
import { MAX_FILES, MAX_SITE_BYTES } from '../snapshots/files.ts';
import { metadataBytes, sha256, type Snapshot } from '../snapshots/manifest.ts';
import { snapshotBase } from '../snapshots/versions.ts';
import { downloadRelease, type Get, resolveRelease, stableTags } from './github.ts';
import { liveHistory, restorePreview, siteReader } from './history.ts';
import { deploymentUrls } from './live.ts';
import { planPublication, type Request } from './plan.ts';

interface Options {
	readonly request: Request;
	readonly get: Get;
	readonly docsUrl: string;
	readonly fetchSite?: typeof fetch;
	readonly work: string;
	readonly previewBuild?: { dist: string; commit: string };
	readonly smoke: (dist: string, base: string) => Promise<void>;
}

interface Candidate {
	readonly snapshot: Snapshot;
	readonly archive: Buffer;
	readonly previousRelease: string;
}

/** Exercise the real assembly path before the candidate exists on GitHub. */
export function preflightRelease(
	options: Omit<Options, 'request' | 'previewBuild'>,
	candidate: Candidate,
): Promise<VersionIndex> {
	const { version: tag, base } = candidate.snapshot;
	return assemble(
		{ ...options, request: { tag, base, refresh: false, publish: false } },
		candidate,
	);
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

async function preparePreview(
	options: Options,
	preview: Snapshot | undefined,
	site: ReturnType<typeof siteReader>,
	budget: number,
): Promise<string | undefined> {
	const { request, previewBuild, work } = options;
	const output = join(work, 'next');
	if (request.refresh) {
		if (!previewBuild) throw new Error('Missing reviewed preview build.');
		createSnapshot({ ...previewBuild, base: request.base, version: 'next', output });
		return output;
	}
	if (!preview) return;
	const dist = await restorePreview(site, work, budget);
	const restored = createSnapshot({ ...preview, dist, output });
	if (restored.sha256 !== preview.sha256) throw new Error('Published preview has changed.');
	return output;
}

async function verifySite(options: Options, index: VersionIndex, pages: string) {
	const { base } = index;
	await options.smoke(pages, base);
	for (const { version } of index.versions) {
		await options.smoke(join(pages, version), snapshotBase(base, version));
	}
}

async function published(get: Get, version: string, base: string) {
	const snapshot = await resolveRelease(get, version, base);
	const archive = await downloadRelease(get, version, snapshot.archive);
	return { snapshot, archive };
}

/** Resolve every release from its protected tag, even if already listed on Pages. */
async function assemble(options: Options, candidate?: Candidate): Promise<VersionIndex> {
	const { get, request, work } = options;
	const { root } = deploymentUrls(options.docsUrl, request.tag, request.base);
	const site = siteReader(root, options.fetchSite);
	const tags = await stableTags(get);
	const { previous, live } = await liveHistory(site, work, request.base);
	const plan = planPublication(request, tags, live, candidate?.previousRelease);
	const snapshots: string[] = [];
	let budget = MAX_SITE_BYTES;
	for (const version of plan.releases) {
		const { archive, snapshot } =
			candidate && version === request.tag
				? candidate
				: await published(get, version, request.base);
		const output = join(work, version);
		budget -= unpackSnapshot(archive, snapshot, output, budget);
		snapshots.push(output);
	}
	const preview = await preparePreview(options, plan.preview, site, budget);
	if (preview) snapshots.push(preview);
	const pages = join(work, 'pages');
	const index = assembleSite({ snapshots, previous, output: pages });
	if (
		request.expectedIndex &&
		(request.tag !== index.latest || sha256(metadataBytes(index)) !== request.expectedIndex)
	) {
		throw new Error('Publication differs from the pre-release check.');
	}
	await verifySite(options, index, pages);
	return index;
}

/** Pages must fetch the actual published bytes, including the requested release. */
export function preparePublication(options: Options): Promise<VersionIndex> {
	return assemble(options);
}
