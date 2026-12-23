import { accessSync, constants, lstatSync, mkdirSync, opendirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import root from '../../../package.json' with { type: 'json' };
import { isRecord } from '../../../src/mcp/arguments.ts';
import { readBytes, writeNew } from '../../docs/snapshots/files.ts';
import { BIN, packageIntegrity } from '../npmPackage.ts';
import type { smokePackages } from '../package-npm.ts';
import { check, run, type Sandbox } from './environment.ts';

type Packages = ReturnType<typeof smokePackages>;
type Artifact = Packages['candidate'];
const MAX_FILES = 64;
const MAX_BYTES = 128 * 1024;
const INSTALL_FLAGS = ['--global', '--offline', '--ignore-scripts', '--no-audit', '--no-fund'];

/** Snapshot only the small synthetic trees, counting directories and never following links. */
function snapshot(paths: readonly string[]) {
	const state = new Map<string, { mode: number; bytes?: Buffer }>();
	function visit(path: string, depth: number) {
		check(depth < 10 && state.size < MAX_FILES, 'Unexpected fixture growth.');
		const info = lstatSync(path);
		const mode = info.mode;
		if (info.isFile()) {
			state.set(path, { mode, bytes: readBytes(path, MAX_BYTES) });
			return;
		}
		check(info.isDirectory() && realpathSync(path) === path, 'Unexpected fixture link.');
		state.set(path, { mode });
		const dir = opendirSync(path);
		try {
			for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
				visit(join(path, entry.name), depth + 1);
			}
		} finally {
			dir.closeSync();
		}
	}
	for (const path of paths) visit(path, 0);
	return state;
}

export function preserve(...paths: string[]) {
	const before = snapshot(paths);
	return () => check(isDeepStrictEqual(before, snapshot(paths)), 'Unexpected change to user data.');
}

export function saveArtifact(box: Sandbox, label: keyof Packages, artifact: Artifact) {
	const directory = join(box.root, label);
	mkdirSync(directory);
	writeNew(directory, artifact.filename, artifact.bytes);
	const path = join(directory, artifact.filename);
	const bytes = readBytes(path, artifact.bytes.length);
	check(artifact.integrity === packageIntegrity(bytes), 'Tarball integrity mismatch.');
	return path;
}

function installation(box: Sandbox) {
	return join(box.prefix, 'lib/node_modules', root.name);
}

export function verifyInstallation(box: Sandbox, version: string, posthogProjectToken?: string) {
	const base = installation(box);
	const manifest: unknown = JSON.parse(
		readBytes(join(base, 'package.json'), 8192).toString('utf8'),
	);
	check(
		isRecord(manifest) && manifest.name === root.name && manifest.version === version,
		'Wrong installed package.',
	);
	check(
		manifest.posthogProjectToken === posthogProjectToken,
		'Unexpected installed PostHog project token.',
	);
	check(
		isDeepStrictEqual(manifest.os, ['darwin']) && isDeepStrictEqual(manifest.cpu, ['x64']),
		'Unexpected platform support.',
	);
	for (const [name, target] of Object.entries(BIN)) {
		const path = join(box.bin, name);
		check(lstatSync(path).isSymbolicLink(), 'Missing npm executable link.');
		check(realpathSync(path) === join(base, target), 'Executable resolves outside the package.');
		accessSync(path, constants.X_OK);
	}
	const { stdout } = run(box, 'lore', ['version']);
	check(stdout.trim() === `lore ${version}`, 'Incorrect CLI version.');
}

export function verifyRemoval(box: Sandbox) {
	const paths = [installation(box), ...Object.keys(BIN).map((name) => join(box.bin, name))];
	for (const path of paths) {
		check(!lstatSync(path, { throwIfNoEntry: false }), 'Package or executable left behind.');
	}
}

export function rejectPlatforms(box: Sandbox, packages: Packages) {
	for (const label of ['otherOS', 'otherCPU'] as const) {
		const file = saveArtifact(box, label, packages[label]);
		const args = ['install', ...INSTALL_FLAGS, '--prefix', box.prefix, file];
		const { stderr } = run(box, 'npm', args, { expected: 1 });
		check(stderr.includes('EBADPLATFORM'), 'Expected incompatible platform rejection.');
		verifyRemoval(box);
	}
}

export function install(box: Sandbox, file: string, version: string, posthogProjectToken?: string) {
	run(box, 'npm', ['install', ...INSTALL_FLAGS, '--prefix', box.prefix, file]);
	verifyInstallation(box, version, posthogProjectToken);
}

export function uninstall(box: Sandbox) {
	run(box, 'npm', ['uninstall', ...INSTALL_FLAGS, '--prefix', box.prefix, root.name]);
	verifyRemoval(box);
}
