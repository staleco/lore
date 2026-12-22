import { appendFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '../../package.json' with { type: 'json' };
import { downloadRelease, githubReader } from './publication/github.ts';
import { preflightRelease, smokeMount } from './publication/prepare.ts';
import { packSnapshot } from './snapshots/archive.ts';
import { createSnapshot } from './snapshots/create.ts';
import { writeNew } from './snapshots/files.ts';
import { metadataBytes, sha256 } from './snapshots/manifest.ts';
import { annotation, documentationUrl, releaseAsset } from './snapshots/provenance.ts';
import { siteBase } from './snapshots/versions.ts';

async function verifyCandidate(version: string, base: string, work: string, commit: string) {
	const {
		PREVIOUS_VERSION: previous,
		PUBLICATION_STATE: state,
		GH_TOKEN,
		GITHUB_REPOSITORY,
	} = process.env;
	if (!previous || !state) throw new Error('Expected prior version and publication state.');
	const get = githubReader(GITHUB_REPOSITORY ?? '', GH_TOKEN ?? '');
	const directory = join(work, 'snapshot');
	const snapshot = createSnapshot({ version, base, commit, output: directory, dist: 'site/dist' });
	const bytes = packSnapshot(directory, snapshot.sha256);
	const index = await preflightRelease(
		{
			work,
			state,
			candidate: snapshot,
			download: (tag) => downloadRelease(get, tag),
			smoke: smokeMount,
		},
		bytes,
		`v${previous}`,
	);
	return { snapshot, bytes, index };
}

/** Dry runs use the dispatch SHA only as a local placeholder and never emit release assets. */
async function main() {
	const { DOCS_URL: url, GITHUB_OUTPUT: output, RUNNER_TEMP: temp } = process.env;
	if (!url || !output || !temp) throw new Error('Missing release runner context.');
	const version = `v${manifest.version}`;
	documentationUrl(url, version);
	const base = siteBase(new URL(url).pathname);
	const action = process.argv[2];
	if (action === 'plan') {
		appendFileSync(output, `tag=${version}\nbase=${base}\n`);
		return;
	}
	if (action !== 'verify' && action !== 'pack') throw new Error('Unknown candidate action.');
	const work = mkdtempSync(join(temp, 'release-docs-'));
	const commit = (action === 'pack' ? process.env.TESTED_COMMIT : process.env.GITHUB_SHA) ?? '';
	const { snapshot, bytes, index } = await verifyCandidate(version, base, work, commit);
	if (action === 'verify') return;
	const proof = annotation({ ...snapshot, archive: sha256(bytes) });
	writeNew(work, releaseAsset(version), bytes);
	writeNew(work, 'annotation.txt', Buffer.from(`${proof}\n`));
	appendFileSync(output, `work=${work}\nasset=${join(work, releaseAsset(version))}\n`);
	appendFileSync(output, `index=${sha256(metadataBytes(index))}\n`);
}

if (import.meta.main) await main();
