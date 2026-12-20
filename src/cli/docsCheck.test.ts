import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { syntheticPolicy } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { run } from './run.ts';

const previousXdg = process.env.XDG_CONFIG_HOME;

afterEach(() => {
	if (previousXdg === undefined) {
		delete process.env.XDG_CONFIG_HOME;
	} else {
		process.env.XDG_CONFIG_HOME = previousXdg;
	}
});

function seedProject(root: string) {
	const docsRoot = join(root, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	mkdirSync(join(docsRoot, 'guides'), { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify(
			{
				...syntheticPolicy('Atlas'),
				docsRoot: './docs',
				adr: { directory: 'decisions', digits: 4, bucketSize: null },
			},
			null,
			2,
		)}\n`,
	);
	writeFileSync(
		join(docsRoot, 'decisions', '0001-start.md'),
		'---\nnumber: "0001"\ntitle: Start\nstatus: accepted\n---\nSee [guide](../guides/intro.md).\n',
	);
	writeFileSync(
		join(docsRoot, 'guides', 'intro.md'),
		'---\ntitle: Intro\nstatus: active\n---\nWelcome.\n',
	);
	return {
		base: realpathSync.native(root),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

async function execCli(argv: readonly string[]) {
	return run(argv, Readable.from([]), new AbortController().signal);
}

describe('lore docs check', () => {
	it('passes cleanly across --config, --workspace, and --project in text and --json modes', async () => {
		const { directory, home, config } = syntheticRegistry();
		process.env.XDG_CONFIG_HOME = config;
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'));
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});

		const textOut = await execCli([
			'docs',
			'check',
			'--config',
			atlas.policyPath,
			'--root',
			atlas.docsRoot,
		]);
		expect(textOut.code).toBe(0);
		expect(textOut.stderr).toBe('');
		expect(textOut.stdout).toContain('Docs check: verified');
		expect(textOut.stdout).toContain('Documents: 2');
		expect(textOut.stdout).toContain('Errors: 0');
		expect(textOut.stdout).not.toContain(home);

		for (const selector of [
			['--workspace', atlas.base],
			['--project', 'atlas'],
			['--config', atlas.policyPath],
		]) {
			const jsonOut = await execCli(['docs', 'check', ...selector, '--json']);
			expect(jsonOut.code, selector.join(' ')).toBe(0);
			expect(jsonOut.stderr).toBe('');
			expect(jsonOut.stdout).not.toContain(home);
			expect(JSON.parse(jsonOut.stdout)).toEqual({
				ok: true,
				totalDocs: 2,
				findings: [],
				truncated: false,
				totals: { errors: 0, warnings: 0 },
			});
		}
	});

	it('returns exit 1 with completed sanitized text/JSON report when audit errors exist', async () => {
		const { home } = syntheticRegistry();
		const atlas = seedProject(join(home, 'atlas'));
		writeFileSync(
			join(atlas.docsRoot, 'guides', 'intro.md'),
			'# Intro\n\nBroken [link](missing.md) and [outside](../../README.md).\n',
		);

		const textOut = await execCli(['docs', 'check', '--config', atlas.policyPath]);
		expect(textOut.code).toBe(1);
		expect(textOut.stderr).toContain('1 error(s)');
		expect(textOut.stdout).toContain('Docs check: failed');
		expect(textOut.stdout).toContain('FAIL  guides/intro.md:3 [broken-link]');
		expect(textOut.stdout).toContain('WARN  guides/intro.md:3 [external-relative-link]');
		expect(textOut.stdout).not.toContain(home);

		const jsonOut = await execCli(['docs', 'check', '--config', atlas.policyPath, '--json']);
		expect(jsonOut.code).toBe(1);
		expect(jsonOut.stderr).toContain('1 error(s)');
		expect(jsonOut.stdout).not.toContain(home);
		expect(JSON.parse(jsonOut.stdout)).toMatchObject({
			ok: false,
			totalDocs: 2,
			truncated: false,
			totals: { errors: 1, warnings: 1 },
		});

		const errorsOnlyText = await execCli([
			'docs',
			'check',
			'--config',
			atlas.policyPath,
			'--errors-only',
		]);
		expect(errorsOnlyText.code).toBe(1);
		expect(errorsOnlyText.stdout).toContain('FAIL  guides/intro.md:3 [broken-link]');
		expect(errorsOnlyText.stdout).not.toContain('WARN  ');
		expect(errorsOnlyText.stdout).toContain('Warnings: 1');

		const errorsOnlyJson = await execCli([
			'docs',
			'check',
			'--config',
			atlas.policyPath,
			'--errors-only',
			'--json',
		]);
		expect(errorsOnlyJson.code).toBe(1);
		const filtered = JSON.parse(errorsOnlyJson.stdout) as {
			findings: { severity: string }[];
			totals: { errors: number; warnings: number };
		};
		expect(filtered.findings).toHaveLength(1);
		expect(filtered.findings[0]?.severity).toBe('error');
		expect(filtered.totals).toEqual({ errors: 1, warnings: 1 });
	});

	it('fails closed with exit 1 and empty stdout on binding failures, and exit 2 on usage errors', async () => {
		const { directory, home, config } = syntheticRegistry();
		process.env.XDG_CONFIG_HOME = config;
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'));

		for (const argv of [
			['docs', 'check', '--config', join(home, 'missing.json'), '--json'],
			['docs', 'check', '--project', 'unknown', '--json'],
			['docs', 'check', '--workspace', atlas.base, '--json'],
		]) {
			const res = await execCli(argv);
			expect(res.code, argv.join(' ')).toBe(1);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
			expect(res.stderr, argv.join(' ')).not.toContain(home);
		}

		for (const argv of [
			['docs'],
			['docs', 'unknown'],
			['docs', 'check'],
			['docs', 'check', '--root', atlas.docsRoot],
			['docs', 'check', '--workspace', atlas.base, '--project', 'atlas'],
			['docs', 'check', '--config', atlas.policyPath, '--project', 'atlas'],
			['docs', 'check', '--config', 'relative/lore.config.json'],
			['docs', 'check', '--config', atlas.policyPath, '--root', './docs'],
		]) {
			const res = await execCli(argv);
			expect(res.code, argv.join(' ')).toBe(2);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	});

	it('audits Lore repository documentation read-only with zero errors', async () => {
		const repoPolicy = resolve(import.meta.dirname, '../../lore.config.json');
		const out = await execCli(['docs', 'check', '--config', repoPolicy, '--json']);
		expect(out.code).toBe(0);
		expect(out.stderr).toBe('');
		const parsed = JSON.parse(out.stdout) as {
			ok: boolean;
			totalDocs: number;
			totals: { errors: number; warnings: number };
		};
		expect(parsed.ok).toBe(true);
		expect(parsed.totalDocs).toBeGreaterThan(20);
		expect(parsed.totals.errors).toBe(0);
	});
});
