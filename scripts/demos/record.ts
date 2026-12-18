import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const USAGE =
	'Usage: node scripts/demos/record.ts [--mode vhs|freeze|all] [--only cli-browse|tui-browse|tui-onboard] [--output DIR] [--dry-run]';

/** Parse CLI flags for the synthetic demo recorder. */
export function parseRecordArgs(argv: readonly string[]): RecordArgs {
	let mode: DemoMode = 'all';
	let only: DemoName | undefined;
	let outputDir: string | undefined;
	let dryRun = false;

	for (let index = 0; index < argv.length; index++) {
		const flag = argv[index];
		if (flag === '--dry-run') {
			dryRun = true;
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

	if (!dryRun && !outputDir) {
		throw new Error(`Specify --output DIR when recording assets (or pass --dry-run). ${USAGE}`);
	}
	return {
		mode,
		dryRun,
		...(only !== undefined && { only }),
		...(outputDir !== undefined && { outputDir }),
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

function stageTape(fixture: DemoFixture, name: DemoName, outputFile: string): string {
	const source = readFileSync(join(TAPES_DIR, `${name}.tape`), 'utf8');
	const rendered = source
		.replaceAll('@OUTPUT_FILE@', outputFile)
		.replaceAll('@ATLAS_POLICY@', fixture.policyPath)
		.replaceAll('@ATLAS_WEB@', fixture.workspaceDir);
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
	];
	for (const snap of snapshots) {
		const svgPath = join(outputDir, `${snap.name}.svg`);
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
