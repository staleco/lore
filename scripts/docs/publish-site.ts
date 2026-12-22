import { appendFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { githubReader } from './publication/github.ts';
import { publicationRequest } from './publication/plan.ts';
import { preparePublication, smokeMount } from './publication/prepare.ts';
import { MAX_FILE_BYTES, readBytes } from './snapshots/files.ts';
import { metadataBytes, sha256 } from './snapshots/manifest.ts';

/** Read-only repository access. Only a separate, gated job can deploy the artifact. */
async function main(): Promise<void> {
	const env = process.env;
	const request = publicationRequest(env);
	const get = githubReader(env.GITHUB_REPOSITORY ?? '', env.GH_TOKEN ?? '');
	const { RUNNER_TEMP: temp, GITHUB_OUTPUT: output, GITHUB_SHA: commit } = env;
	if (!temp || !output || !commit) throw new Error('Expected GitHub Actions runner context.');
	const work = mkdtempSync(join(temp, 'docs-'));
	const index = await preparePublication({
		request,
		work,
		docsUrl: env.DOCS_URL ?? '',
		get,
		...(request.refresh && { previewBuild: { dist: 'site/dist', commit } }),
		smoke: smokeMount,
	});
	const digest = sha256(metadataBytes(index));
	const home = (mount: string) =>
		sha256(readBytes(join(work, 'pages', mount, 'index.html'), MAX_FILE_BYTES));
	process.stdout.write(`Verified ${index.versions.length} snapshots; latest ${index.latest}.\n`);
	appendFileSync(output, `index=${digest}\nroot=${home('')}\nrelease=${home(request.tag)}\n`);
	appendFileSync(output, `library=${home('docs')}\n`);
	appendFileSync(output, `work=${work}\npublish=${request.publish}\n`);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		// Never print fetch internals, authorization headers or signed asset URLs.
		const message =
			error instanceof Error && error.constructor === Error && !('code' in error)
				? error.message
				: 'Check the release assets and published documentation.';
		process.stderr.write(`${message}\n`);
		process.exitCode = 1;
	});
}
