import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDemoFixture } from '../../scripts/demos/fixture.ts';
import {
	DEMO_NAMES,
	SITE_DEMOS_DIR,
	parseRecordArgs,
	runDemoRecord,
	type CommandRunner,
} from '../../scripts/demos/record.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const TAPES_DIR = join(REPO_ROOT, 'scripts/demos/tapes');
const FREEZE_CONFIG = join(REPO_ROOT, 'scripts/demos/freeze.json');
const tempDirs: string[] = [];

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('createDemoFixture', () => {
	it('creates a valid synthetic Atlas project and linked workspace without touching real HOME', () => {
		const fixture = createDemoFixture();
		const rootPath = fixture.root;
		try {
			const env = {
				...process.env,
				XDG_CONFIG_HOME: fixture.xdgConfigHome,
				NO_COLOR: '1',
			};
			const loreBin = join(fixture.binDir, 'lore');
			const list = spawnSync(loreBin, ['list', '--project', 'atlas'], { encoding: 'utf8', env });
			expect(list.status).toBe(0);
			expect(list.stdout).toContain('architecture/overview.md');
			expect(list.stdout).toContain('decisions/0001-local-first.md');

			const search = spawnSync(loreBin, ['search', 'confinement', '--project', 'atlas'], {
				encoding: 'utf8',
				env,
			});
			expect(search.status).toBe(0);
			expect(search.stdout).toContain('confinement');

			const status = spawnSync(loreBin, ['status', '--workspace', fixture.workspaceDir], {
				encoding: 'utf8',
				env,
			});
			expect(status.status).toBe(0);
			expect(status.stdout).toContain('atlas');

			const docsCheck = spawnSync(loreBin, ['docs', 'check', '--project', 'atlas'], {
				encoding: 'utf8',
				env,
			});
			expect(docsCheck.status).toBe(0);
			expect(docsCheck.stdout).toContain('Docs check: verified');

			const policyCheck = spawnSync(loreBin, ['policy', 'check', '--config', fixture.policyPath], {
				encoding: 'utf8',
				env,
			});
			expect(policyCheck.status).toBe(0);
			expect(policyCheck.stdout).toContain('Policy: verified');
		} finally {
			fixture.cleanup();
		}
		expect(existsSync(rootPath)).toBe(false);
	}, 20_000);
});

describe('VHS tapes and Freeze config', () => {
	it('keeps all checked-in demo assets synthetic and themed with Illuminated Twilight', () => {
		for (const name of DEMO_NAMES) {
			const tape = readFileSync(join(TAPES_DIR, `${name}.tape`), 'utf8');
			expect(tape).toContain('Output "@OUTPUT_FILE@"');
			expect(tape).toContain('#10121c');
			expect(tape).toContain('#6b93ff');
			expect(tape).not.toMatch(/\/Users\/|\/home\//i);
			expect(tape).not.toMatch(/stalehub/i);
		}
		const freeze = JSON.parse(readFileSync(FREEZE_CONFIG, 'utf8')) as {
			background?: string;
			border?: { color?: string };
		};
		expect(freeze.background).toBe('#10121c');
		expect(freeze.border?.color).toBe('#262b3d');

		const tuiBrowse = readFileSync(join(TAPES_DIR, 'tui-browse.tape'), 'utf8');
		expect(tuiBrowse).toContain('Type "2"');
		expect(tuiBrowse).toContain('Type "3"');
		expect(tuiBrowse).toContain('Type "4"');

		const cliBrowse = readFileSync(join(TAPES_DIR, 'cli-browse.tape'), 'utf8');
		expect(cliBrowse).toContain('lore skill list');
		expect(cliBrowse).toContain('lore docs check --project atlas');
		expect(cliBrowse).toContain('lore status --workspace');
		expect(cliBrowse).not.toContain('lore doctor --workspace');
	});
});

describe('record.ts', () => {
	it('validates CLI arguments cleanly', () => {
		expect(parseRecordArgs(['--dry-run'])).toEqual({ mode: 'all', dryRun: true });
		expect(parseRecordArgs(['--', '--dry-run'])).toEqual({ mode: 'all', dryRun: true });
		expect(parseRecordArgs(['--site'])).toEqual({
			mode: 'all',
			outputDir: SITE_DEMOS_DIR,
			dryRun: false,
		});
		expect(
			parseRecordArgs(['--mode', 'vhs', '--only', 'tui-browse', '--output', '/tmp/out']),
		).toEqual({
			mode: 'vhs',
			only: 'tui-browse',
			outputDir: resolve('/tmp/out'),
			dryRun: false,
		});
		expect(() => parseRecordArgs(['--site', '--output', '/tmp/out'])).toThrow('Cannot combine');
		expect(() => parseRecordArgs(['--mode', 'vhs'])).toThrow('--output');
		expect(() => parseRecordArgs(['--mode', 'invalid', '--dry-run'])).toThrow('--mode');
		expect(() => parseRecordArgs(['--only', 'unknown', '--dry-run'])).toThrow('--only');
	});

	it('passes dry-run and reports missing tools clearly when vhs/freeze are absent', () => {
		let output = '';
		runDemoRecord(
			{ mode: 'all', dryRun: true },
			{
				hasTool: () => false,
				hasTuiBinary: () => true,
				writeOut: (text) => {
					output += text;
				},
			},
		);
		expect(output).toContain('Dry-run passed');
		expect(output).toContain('vhs, freeze');
	}, 20_000);

	it('fails with actionable install instructions when recording without vhs or freeze', () => {
		const outDir = mkdtempSync(join(tmpdir(), 'lore-demo-out-'));
		tempDirs.push(outDir);
		expect(() =>
			runDemoRecord(
				{ mode: 'vhs', only: 'cli-browse', outputDir: outDir, dryRun: false },
				{ hasTool: () => false, hasTuiBinary: () => true },
			),
		).toThrow('brew install vhs freeze');
	}, 20_000);

	it('invokes vhs and freeze with staged synthetic tapes when tools are available', () => {
		const outDir = mkdtempSync(join(tmpdir(), 'lore-demo-out-'));
		tempDirs.push(outDir);
		const invoked: string[] = [];
		const runner: CommandRunner = (command, args) => {
			invoked.push(`${command} ${args[0] ?? ''}`.trim());
			return { status: 0, stdout: 'ok\n', stderr: '' };
		};
		let output = '';
		runDemoRecord(
			{ mode: 'all', only: 'cli-browse', outputDir: outDir, dryRun: false },
			{
				hasTool: () => true,
				hasTuiBinary: () => true,
				runner,
				writeOut: (text) => {
					output += text;
				},
			},
		);
		expect(invoked.some((entry) => entry.startsWith('vhs '))).toBe(true);
		expect(invoked.filter((entry) => entry.startsWith('freeze '))).toHaveLength(4);
		expect(output).toContain('Recorded synthetic demos');
	});

	it('refuses symlinked output directories before running vhs or freeze', () => {
		const parent = mkdtempSync(join(tmpdir(), 'lore-demo-symlink-'));
		tempDirs.push(parent);
		const target = mkdtempSync(join(tmpdir(), 'lore-demo-target-'));
		tempDirs.push(target);
		const linkDir = join(parent, 'linked-out');
		symlinkSync(target, linkDir);

		expect(() =>
			runDemoRecord(
				{ mode: 'freeze', only: 'cli-browse', outputDir: linkDir, dryRun: false },
				{
					hasTool: () => true,
					hasTuiBinary: () => true,
					runner: () => ({ status: 0, stdout: 'ok\n', stderr: '' }),
				},
			),
		).toThrow('symlinked output directory');
	});
});
