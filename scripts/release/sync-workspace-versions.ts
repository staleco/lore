import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WORKSPACE_MANIFESTS } from '../ci/check-hygiene.ts';

const SEMVER = /^\d+\.\d+\.\d+$/;

export interface SyncWorkspaceOptions {
	readonly check?: boolean;
}

export interface SyncWorkspaceResult {
	readonly version: string;
	readonly updated: readonly string[];
}

/** Sync private workspace package.json versions to match root package.json exactly. */
export function syncWorkspaceVersions(
	root: string,
	options: SyncWorkspaceOptions = {},
): SyncWorkspaceResult {
	const rootPkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
		version?: unknown;
	};
	if (typeof rootPkg.version !== 'string' || !SEMVER.test(rootPkg.version)) {
		throw new Error(`Invalid root package.json version: ${String(rootPkg.version)}`);
	}
	const version = rootPkg.version;
	const updated: string[] = [];

	for (const rel of WORKSPACE_MANIFESTS) {
		const target = resolve(root, rel);
		const raw = readFileSync(target, 'utf8');
		const pkg = JSON.parse(raw) as Record<string, unknown>;
		if (pkg.version === version) continue;
		updated.push(rel);
		if (!options.check) {
			const next = { ...pkg, version };
			writeFileSync(target, `${JSON.stringify(next, null, '\t')}\n`);
		}
	}

	return { version, updated };
}

function parseArgs(argv: readonly string[]): SyncWorkspaceOptions {
	if (argv.length === 0) return { check: false };
	if (argv.length === 1 && argv[0] === '--check') return { check: true };
	throw new Error('Usage: node scripts/release/sync-workspace-versions.ts [--check]');
}

function main(): void {
	let options: SyncWorkspaceOptions;
	try {
		options = parseArgs(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	const root = resolve(import.meta.dirname, '../..');
	const result = syncWorkspaceVersions(root, options);
	if (options.check && result.updated.length > 0) {
		process.stderr.write(
			`Workspace manifests out of sync with ${result.version}: ${result.updated.join(', ')}\n`,
		);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
