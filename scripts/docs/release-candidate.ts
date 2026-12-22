import { appendFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '../../package.json' with { type: 'json' };
import { smokeMount } from './publication/prepare.ts';
import { packSnapshot, unpackSnapshot } from './snapshots/archive.ts';
import { createSnapshot } from './snapshots/create.ts';
import { writeNew } from './snapshots/files.ts';
import { sha256 } from './snapshots/manifest.ts';
import { annotation, documentationUrl, releaseAsset } from './snapshots/provenance.ts';
import { siteBase, snapshotBase } from './snapshots/versions.ts';

/** The real release checks the bumped commit itself; previews stop before packaging. */
async function main() {
	const { DOCS_URL: url, GITHUB_OUTPUT: output, RUNNER_TEMP: temp } = process.env;
	if (!url || !output || !temp) throw new Error('Missing release runner context.');
	const version = `v${manifest.version}`;
	documentationUrl(url, version);
	const base = siteBase(new URL(url).pathname);
	if (process.argv[2] === 'plan') {
		appendFileSync(output, `tag=${version}\nbase=${base}\n`);
		return;
	}
	const action = process.argv[2];
	if (action !== 'verify' && action !== 'pack') throw new Error('Unknown candidate action.');
	const dist = 'site/dist';
	await smokeMount(dist, snapshotBase(base, version));
	if (action === 'verify') return;
	const work = mkdtempSync(join(temp, 'release-docs-'));
	const commit = process.env.TESTED_COMMIT ?? '';
	const directory = join(work, 'snapshot');
	const snapshot = createSnapshot({ version, base, commit, output: directory, dist });
	const bytes = packSnapshot(directory, snapshot.sha256);
	unpackSnapshot(bytes, snapshot, join(work, 'verified'));
	const proof = annotation({ ...snapshot, archive: sha256(bytes) });
	writeNew(work, releaseAsset(version), bytes);
	writeNew(work, 'annotation.txt', Buffer.from(`${proof}\n`));
	appendFileSync(output, `work=${work}\nasset=${join(work, releaseAsset(version))}\n`);
}

if (import.meta.main) await main();
