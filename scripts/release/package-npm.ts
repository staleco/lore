import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempDisposableSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeNew } from '../docs/snapshots/files.ts';
import { stagePackage, verifyPackage } from './npmPackage.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

class PackagingError extends Error {}

function run(command: string, args: string[], cwd: string, home: string) {
	const result = spawnSync(command, args, {
		cwd,
		env: {
			PATH: process.env.PATH,
			HOME: home,
			TMPDIR: home,
			npm_config_globalconfig: join(home, 'global.npmrc'),
			npm_config_userconfig: join(home, 'user.npmrc'),
			npm_config_cache: join(home, 'cache'),
		},
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout: TIMEOUT_MS,
		killSignal: 'SIGKILL',
		maxBuffer: MAX_OUTPUT_BYTES,
	});
	if (result.error || result.status !== 0) {
		throw new PackagingError(
			command === 'npm'
				? 'Offline npm pack failed. Check npm on PATH and temporary storage.'
				: 'Compilation failed. Check the pinned toolchain and pnpm typecheck --project tsconfig.npm.json.',
		);
	}
	return result.stdout;
}

function build(work: string) {
	const compiled = join(work, 'compiled');
	const stage = join(work, 'package');
	mkdirSync(stage);
	const tsc = fileURLToPath(import.meta.resolve('typescript/bin/tsc'));
	const listing = run(
		process.execPath,
		[
			tsc,
			'--project',
			'tsconfig.npm.json',
			'--outDir',
			compiled,
			'--listEmittedFiles',
			'--pretty',
			'false',
		],
		ROOT,
		work,
	);
	const inventory = stagePackage(ROOT, compiled, stage, listing);
	const output = run(
		'npm',
		['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', work],
		stage,
		work,
	);
	try {
		return verifyPackage(work, JSON.parse(output), inventory);
	} catch {
		throw new PackagingError('Check the npm pack report, archive inventory and integrity.');
	}
}

function packageBytes(temp: string) {
	const work = mkdtempDisposableSync(join(temp, 'lore-stage-'));
	try {
		return build(work.path);
	} finally {
		work.remove();
	}
}

function main() {
	if (process.argv.length !== 2) {
		process.stderr.write('Usage: pnpm package:npm\n');
		process.exitCode = 2;
		return;
	}
	const temp = realpathSync(tmpdir());
	const { filename, bytes, integrity } = packageBytes(temp);
	const output = mkdtempDisposableSync(join(temp, 'lore-npm-'));
	try {
		writeNew(output.path, filename, bytes);
	} catch (error) {
		output.remove();
		throw error;
	}
	const summary = { path: join(output.path, filename), size: bytes.length, integrity };
	process.stdout.write(`${JSON.stringify(summary)}\n`);
}

try {
	main();
} catch (error) {
	const advice =
		error instanceof PackagingError ? error.message : 'Check runtime files and temporary storage.';
	process.stderr.write(`Packaging failed. ${advice}\n`);
	process.exitCode = 1;
}
