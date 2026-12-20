import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDemoFixture, type DemoFixture } from './fixture.ts';

export type DemoMode = 'vhs' | 'freeze' | 'all';
export type DemoName = 'cli-browse' | 'tui-browse' | 'tui-onboard';

export interface RecordArgs {
	readonly mode: DemoMode;
	readonly only?: DemoName;
	readonly outputDir?: string;
	readonly dryRun: boolean;
}

export interface CommandResult {
	readonly status: number;
	readonly stdout: string;
	readonly stderr: string;
}

export type CommandRunner = (
	command: string,
	args: readonly string[],
	env: NodeJS.ProcessEnv,
) => CommandResult;

export interface RecordOptions {
	readonly hasTool?: (name: string) => boolean;
	readonly hasTuiBinary?: () => boolean;
	readonly runner?: CommandRunner;
	readonly writeOut?: (text: string) => void;
}

export const DEMO_NAMES: readonly DemoName[] = ['cli-browse', 'tui-browse', 'tui-onboard'];
const MODES: ReadonlySet<string> = new Set<DemoMode>(['vhs', 'freeze', 'all']);
const TUI_DEMOS: ReadonlySet<DemoName> = new Set<DemoName>(['tui-browse', 'tui-onboard']);
const TAPES_DIR = resolve(import.meta.dirname, 'tapes');
const FREEZE_CONFIG = resolve(import.meta.dirname, 'freeze.json');
const TUI_BINARY = resolve(import.meta.dirname, '../../packages/lore-tui/bin/lore-tui');
export const SITE_DEMOS_DIR = resolve(import.meta.dirname, '../../site/public/demos');
const UNREPLACED_PLACEHOLDER = /@[A-Z0-9_]+@/;
const USAGE =
	'Usage: node scripts/demos/record.ts [--mode vhs|freeze|all] [--only cli-browse|tui-browse|tui-onboard] [--output DIR | --site] [--dry-run]';

/** Parse CLI flags for the synthetic demo recorder. */
export function parseRecordArgs(argv: readonly string[]): RecordArgs {
	let mode: DemoMode = 'all';
	let only: DemoName | undefined;
	let outputDir: string | undefined;
	let siteOutput = false;
	let dryRun = false;

	const start = argv[0] === '--' ? 1 : 0;
	for (let index = start; index < argv.length; index++) {
		const flag = argv[index];
		if (flag === '--dry-run') {
			dryRun = true;
			continue;
		}
		if (flag === '--site') {
			siteOutput = true;
			continue;
		}
		if (flag === '--mode') {
			const value = argv[++index] ?? '';
			if (!MODES.has(value)) throw new Error(`Invalid --mode "${value}". ${USAGE}`);
			mode = value as DemoMode;
			continue;
		}
		if (flag === '--only') {
			const value = argv[++index] ?? '';
			if (!DEMO_NAMES.includes(value as DemoName)) {
				throw new Error(`Invalid --only "${value}". ${USAGE}`);
			}
			only = value as DemoName;
			continue;
		}
		if (flag === '--output') {
			const value = argv[++index] ?? '';
			if (!value) throw new Error(`Missing value for --output. ${USAGE}`);
			outputDir = resolve(value);
			continue;
		}
		throw new Error(`Unknown argument "${flag}". ${USAGE}`);
	}

	if (siteOutput && outputDir) {
		throw new Error(`Cannot combine --site and --output. ${USAGE}`);
	}
	const resolvedOutput = siteOutput ? SITE_DEMOS_DIR : outputDir;
	if (!dryRun && !resolvedOutput) {
		throw new Error(
			`Specify --output DIR or --site when recording assets (or pass --dry-run). ${USAGE}`,
		);
	}
	return {
		mode,
		dryRun,
		...(only !== undefined && { only }),
		...(resolvedOutput !== undefined && { outputDir: resolvedOutput }),
	};
}

function defaultHasTool(name: string): boolean {
	const check = spawnSync('which', [name], { encoding: 'utf8' });
	return check.status === 0;
}

function defaultRun(
	command: string,
	args: readonly string[],
	env: NodeJS.ProcessEnv,
): CommandResult {
	const result = spawnSync(command, args, { encoding: 'utf8', env });
	if (result.error) throw result.error;
	return {
		status: result.status ?? 1,
		stdout: result.stdout ?? '',
		stderr: result.stderr ?? '',
	};
}

function selectedDemos(only?: DemoName): readonly DemoName[] {
	return only ? [only] : DEMO_NAMES;
}

function buildDemoEnv(fixture: DemoFixture, emptyRegistry: boolean): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {
		...process.env,
		PATH: `${fixture.binDir}:${process.env.PATH ?? ''}`,
		XDG_CONFIG_HOME: emptyRegistry ? fixture.emptyXdgConfigHome : fixture.xdgConfigHome,
		ATLAS_WEB: fixture.workspaceDir,
		ATLAS_POLICY: fixture.policyPath,
	};
	delete env.NO_COLOR;
	return env;
}

function assertSafeOutputDir(outputDir: string): void {
	try {
		const stats = lstatSync(outputDir);
		if (stats.isSymbolicLink()) {
			throw new Error(`Refusing to write demos through symlinked output directory: ${outputDir}`);
		}
		if (!stats.isDirectory()) {
			throw new Error(`Output path exists and is not a directory: ${outputDir}`);
		}
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
		throw error;
	}
}

function assertSafeOutputFile(filePath: string): void {
	try {
		const stats = lstatSync(filePath);
		if (stats.isSymbolicLink()) {
			throw new Error(`Refusing to overwrite symlinked output file: ${filePath}`);
		}
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
		throw error;
	}
}

function stageTape(fixture: DemoFixture, name: DemoName, outputFile: string): string {
	const source = readFileSync(join(TAPES_DIR, `${name}.tape`), 'utf8');
	const rendered = source
		.replaceAll('@OUTPUT_FILE@', outputFile)
		.replaceAll('@ATLAS_POLICY@', fixture.policyPath)
		.replaceAll('@ATLAS_WEB@', fixture.workspaceDir);
	const leftover = rendered.match(UNREPLACED_PLACEHOLDER);
	if (leftover) {
		throw new Error(`Unreplaced placeholder ${leftover[0]} in tape ${name}.tape`);
	}
	const stagedDir = join(fixture.root, 'staged-tapes');
	mkdirSync(stagedDir, { recursive: true });
	const stagedPath = join(stagedDir, `${name}.tape`);
	writeFileSync(stagedPath, rendered, 'utf8');
	return stagedPath;
}

function verifySyntheticCli(fixture: DemoFixture, runner: CommandRunner): void {
	const env = buildDemoEnv(fixture, false);
	const checks: readonly (readonly string[])[] = [
		['list', '--project', 'atlas'],
		['search', 'confinement', '--project', 'atlas'],
		['adr', 'list', '--project', 'atlas'],
		['skill', 'list'],
		['docs', 'check', '--project', 'atlas'],
		['policy', 'check', '--config', fixture.policyPath],
		['status', '--workspace', fixture.workspaceDir],
	];
	for (const cmdArgs of checks) {
		const res = runner(join(fixture.binDir, 'lore'), cmdArgs, env);
		if (res.status !== 0) {
			throw new Error(`Synthetic lore ${cmdArgs.join(' ')} failed: ${res.stderr.trim()}`);
		}
	}
}

function missingTools(
	args: RecordArgs,
	demos: readonly DemoName[],
	hasTool: (name: string) => boolean,
	hasTuiBinary: () => boolean,
): string[] {
	const missing: string[] = [];
	if ((args.mode === 'vhs' || args.mode === 'all') && !hasTool('vhs')) missing.push('vhs');
	if ((args.mode === 'freeze' || args.mode === 'all') && !hasTool('freeze')) missing.push('freeze');
	if (demos.some((name) => TUI_DEMOS.has(name)) && !hasTuiBinary()) {
		missing.push('packages/lore-tui/bin/lore-tui (run: pnpm run build:tui)');
	}
	return missing;
}

function recordVhs(
	fixture: DemoFixture,
	demos: readonly DemoName[],
	outputDir: string,
	runner: CommandRunner,
): void {
	for (const name of demos) {
		const gifPath = join(outputDir, `${name}.gif`);
		assertSafeOutputFile(gifPath);
		const tapePath = stageTape(fixture, name, gifPath);
		const env = buildDemoEnv(fixture, name === 'tui-onboard');
		const res = runner('vhs', [tapePath], env);
		if (res.status !== 0) {
			throw new Error(`vhs failed for ${name}: ${res.stderr.trim() || res.stdout.trim()}`);
		}
	}
}

function recordFreeze(fixture: DemoFixture, outputDir: string, runner: CommandRunner): void {
	const env = buildDemoEnv(fixture, false);
	const snapshots: readonly { readonly name: string; readonly command: string }[] = [
		{ name: 'cli-list', command: 'lore list --project atlas' },
		{ name: 'cli-search', command: 'lore search "confinement" --project atlas' },
		{ name: 'cli-adr', command: 'lore adr list --project atlas' },
		{ name: 'cli-audit', command: 'lore docs check --project atlas' },
	];
	for (const snap of snapshots) {
		const svgPath = join(outputDir, `${snap.name}.svg`);
		assertSafeOutputFile(svgPath);
		const res = runner(
			'freeze',
			['--config', FREEZE_CONFIG, '--execute', snap.command, '--output', svgPath],
			env,
		);
		if (res.status !== 0) {
			throw new Error(`freeze failed for ${snap.name}: ${res.stderr.trim() || res.stdout.trim()}`);
		}
	}
}

/** Validate or execute synthetic VHS and Freeze demo recordings against a disposable Atlas fixture. */
export function runDemoRecord(args: RecordArgs, options: RecordOptions = {}): void {
	const hasTool = options.hasTool ?? defaultHasTool;
	const hasTuiBinary = options.hasTuiBinary ?? (() => existsSync(TUI_BINARY));
	const runner = options.runner ?? defaultRun;
	const writeOut = options.writeOut ?? ((text: string) => process.stdout.write(text));
	const demos = selectedDemos(args.only);

	JSON.parse(readFileSync(FREEZE_CONFIG, 'utf8'));

	const fixture = createDemoFixture();
	try {
		verifySyntheticCli(fixture, runner);
		const missing = missingTools(args, demos, hasTool, hasTuiBinary);

		if (args.dryRun) {
			for (const name of demos) {
				stageTape(fixture, name, join(fixture.root, `${name}.gif`));
			}
			const toolNote =
				missing.length === 0
					? 'All required tools available.'
					: `Missing for live recording: ${missing.join(', ')} (install with: brew install vhs freeze).`;
			writeOut(`Dry-run passed for ${demos.join(', ')} (mode: ${args.mode}).\n${toolNote}\n`);
			return;
		}

		if (missing.length > 0) {
			throw new Error(
				`Missing prerequisites: ${missing.join(', ')}. Install VHS/Freeze (e.g. brew install vhs freeze) and build the TUI (pnpm run build:tui) before recording.`,
			);
		}

		const outputDir = args.outputDir ?? '';
		assertSafeOutputDir(outputDir);
		mkdirSync(outputDir, { recursive: true });
		if (args.mode === 'vhs' || args.mode === 'all') {
			recordVhs(fixture, demos, outputDir, runner);
		}
		if (args.mode === 'freeze' || args.mode === 'all') {
			recordFreeze(fixture, outputDir, runner);
		}
		writeOut(`Recorded synthetic demos (${args.mode}) to ${outputDir}\n`);
	} finally {
		fixture.cleanup();
	}
}

function main(): void {
	let args: RecordArgs;
	try {
		args = parseRecordArgs(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	try {
		runDemoRecord(args);
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
