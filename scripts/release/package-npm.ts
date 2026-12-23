import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempDisposableSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import root from '../../package.json' with { type: 'json' };
import { writeNew } from '../docs/snapshots/files.ts';
import {
	packageFilename,
	packageIntegrity,
	packageManifest,
	PackagingError,
	stagePackage,
	verifyPackage,
} from './npmPackage.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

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

function compile(work: string, posthogProjectToken?: string) {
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
	const inventory = stagePackage({ rootDir: ROOT, compiled, stage, listing }, posthogProjectToken);
	return { work, stage, inventory };
}

function pack(build: ReturnType<typeof compile>, label: string, version = root.version) {
	const { work, stage, inventory } = build;
	const destination = join(work, label);
	mkdirSync(destination);
	const output = run(
		'npm',
		['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', destination],
		stage,
		work,
	);
	try {
		return { ...verifyPackage(destination, JSON.parse(output), inventory, version), version };
	} catch {
		throw new PackagingError('Check the npm pack report, archive inventory and integrity.');
	}
}

function withStage<T>(
	temp: string,
	posthogProjectToken: string | undefined,
	collect: (build: ReturnType<typeof compile>) => T,
) {
	const work = mkdtempDisposableSync(join(temp, 'lore-stage-'));
	try {
		return collect(compile(work.path, posthogProjectToken));
	} finally {
		work.remove();
	}
}

/** Only the smoke runner needs alternate manifests. Compile once and vary the private stage. */
export function smokePackages(temp: string, posthogProjectToken?: string) {
	return withStage(temp, posthogProjectToken, (build) => {
		const candidate = pack(build, 'candidate');
		const path = join(build.stage, 'package.json');
		const manifest = packageManifest(posthogProjectToken);
		const next = root.version.replace(/\d+$/, (patch) => String(BigInt(patch) + 1n));
		type Override = Partial<Pick<typeof manifest, 'version' | 'os' | 'cpu'>>;
		function fixture(label: string, change: Override) {
			const data = { ...manifest, ...change };
			const bytes = Buffer.from(`${JSON.stringify(data, null, 2)}\n`);
			writeFileSync(path, bytes);
			const inventory = new Map(build.inventory).set('package.json', bytes.length);
			return pack({ ...build, inventory }, label, data.version);
		}
		return {
			candidate,
			upgrade: fixture('upgrade', { version: next }),
			otherOS: fixture('other-os', { os: ['linux'] }),
			otherCPU: fixture('other-cpu', { cpu: ['arm64'] }),
		};
	});
}

/** Export the original verified buffer without invoking the compiler or npm again. */
export function saveCandidate(temp: string, candidate: ReturnType<typeof pack>) {
	const { filename, bytes, integrity, version } = candidate;
	if (
		version !== root.version ||
		filename !== packageFilename(version) ||
		integrity !== packageIntegrity(bytes)
	) {
		throw new PackagingError('Unexpected npm candidate.');
	}
	const output = mkdtempDisposableSync(join(temp, 'lore-npm-'));
	try {
		writeNew(output.path, filename, bytes);
	} catch (error) {
		output.remove();
		throw error;
	}
	return { path: join(output.path, filename), size: bytes.length, integrity };
}

function main() {
	if (process.argv.length !== 2) {
		process.stderr.write('Usage: pnpm package:npm\n');
		process.exitCode = 2;
		return;
	}
	const temp = realpathSync(tmpdir());
	const candidate = withStage(temp, undefined, (build) => pack(build, 'candidate'));
	const summary = saveCandidate(temp, candidate);
	process.stdout.write(`${JSON.stringify(summary)}\n`);
}

if (import.meta.main) {
	try {
		main();
	} catch (error) {
		const advice =
			error instanceof PackagingError
				? error.message
				: 'Check runtime files and temporary storage.';
		process.stderr.write(`Packaging failed. ${advice}\n`);
		process.exitCode = 1;
	}
}
