import { appendFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { entries, readBytes } from '../docs/snapshots/files.ts';
import { sha256 } from '../docs/snapshots/manifest.ts';
import { isReleaseTag } from '../docs/snapshots/versions.ts';
import { MAX_PACKAGE_BYTES, packageFilename, packageIntegrity } from './npmPackage.ts';
import { SmokeFailure } from './npmSmoke/environment.ts';
import { smokeNpm } from './npmSmoke/runner.ts';
import { PackagingError, saveCandidate } from './package-npm.ts';

export interface NpmTarget {
	readonly tag: string;
	readonly version: string;
	readonly commit: string;
	readonly publish: boolean;
}

/** An operator check, not a credential. Rebuilds must produce byte-identical archives. */
export function npmCode(target: NpmTarget, integrity: string) {
	const { tag, version, commit } = target;
	if (
		!isReleaseTag(tag) ||
		tag !== `v${version}` ||
		!/^[a-f0-9]{40}$/.test(commit) ||
		!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)
	) {
		throw new Error('Expected a verified npm release and tarball digest.');
	}
	const evidence = JSON.stringify(['@staleco/lore', tag, commit, integrity]);
	return sha256(Buffer.from(evidence)).slice(0, 16);
}

/** Bind the exact file to the separately transmitted smoke result before npm can read it. */
export function npmHandoff(directory: string, target: NpmTarget, env: NodeJS.ProcessEnv) {
	const filename = packageFilename(target.version);
	if (entries(directory, 1)[0] !== filename) throw new Error('Unexpected npm artifact.');
	const path = join(directory, filename);
	const bytes = readBytes(path, MAX_PACKAGE_BYTES);
	const integrity = packageIntegrity(bytes);
	if (!bytes.length || integrity !== env.EXPECTED_INTEGRITY) {
		throw new Error('Tarball differs from the tested package.');
	}
	if (target.publish && env.DRY_RUN_CODE !== npmCode(target, integrity)) {
		throw new Error('Invalid dry_run_code. Repeat the npm dry run for this release.');
	}
	return { path, integrity };
}

export function npmSummary(target: NpmTarget, integrity: string, registered: boolean) {
	const lines = [
		`## npm ${target.publish ? 'publication' : 'dry run'} — @staleco/lore@${target.version}`,
		'',
		`- Commit: \`${target.commit}\``,
		`- Integrity: \`${integrity}\``,
		'- ✓ Frozen install, repository checks and tarball inventory',
		'- ✓ Intel macOS installation, CLI, MCP and read-only isolation',
		'- ✓ Synthetic upgrade, downgrade, removal and data preservation',
		'',
	];
	let code: string | undefined;
	if (!target.tag) {
		lines.push('Branch check only. Select a published release to check npm eligibility.');
	} else if (!registered) {
		if (target.publish) throw new Error('Missing npm package registration.');
		lines.push('No public package found. Complete npm setup and repeat the tagged dry run.');
	} else if (target.publish) {
		lines.push('✓ Verified the public version, `latest` and SHA-512 integrity on npm.');
	} else {
		code = npmCode(target, integrity);
		lines.push('✓ Published GitHub release and npm version eligibility', '');
		lines.push('### npm dry-run confirmation code', '', '```text', code, '```');
	}
	return { summary: `${lines.join('\n')}\n`, code };
}

/** Export only after the complete lifecycle and disposal have succeeded. */
function main() {
	const { RUNNER_TEMP: temp, GITHUB_OUTPUT: output } = process.env;
	if (!temp || !output) throw new Error('Missing runner context.');
	const candidate = smokeNpm((line) => process.stdout.write(`${line}\n`));
	const { path, integrity } = saveCandidate(realpathSync(temp), candidate);
	appendFileSync(output, `path=${path}\nintegrity=${integrity}\n`);
}

if (import.meta.main) {
	try {
		main();
	} catch (error) {
		const detail =
			error instanceof SmokeFailure || error instanceof PackagingError
				? error.message
				: 'Could not export the tested npm package.';
		process.stderr.write(`${detail}\n`);
		process.exitCode = 1;
	}
}
