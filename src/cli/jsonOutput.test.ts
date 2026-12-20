import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { syntheticPolicy } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { recordProgressTopic } from '../skills/progressStorage.ts';
import { run } from './run.ts';

const previousXdg = process.env.XDG_CONFIG_HOME;

afterEach(() => {
	if (previousXdg === undefined) {
		delete process.env.XDG_CONFIG_HOME;
	} else {
		process.env.XDG_CONFIG_HOME = previousXdg;
	}
});

function seedAtlas(root: string) {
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
		join(docsRoot, 'decisions', '0004-ownership.md'),
		'---\nnumber: "0004"\ntitle: Map ownership\nstatus: accepted\n---\n\n# Map ownership\n\nCartography owns layers.\n',
	);
	writeFileSync(
		join(docsRoot, 'guides', 'testing.md'),
		'---\ntitle: Testing guide\nstatus: active\n---\n\nRun unit tests.\n',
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

describe('read-only CLI --json contract', () => {
	it('returns valid structured JSON on exit 0 across all supported read-only commands', async () => {
		const { directory, home, config } = syntheticRegistry();
		process.env.XDG_CONFIG_HOME = config;
		initializeRegistry(directory);
		const atlas = seedAtlas(join(home, 'atlas'));
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});

		const ver = await execCli(['version', '--json']);
		expect(ver.code).toBe(0);
		expect(ver.stderr).toBe('');
		expect(JSON.parse(ver.stdout)).toEqual({ name: 'lore', version: manifest.version });

		const disc = await execCli(['discovery', '--json']);
		expect(disc.code).toBe(0);
		expect(JSON.parse(disc.stdout)).toEqual({ discovery: 'explicit' });

		const plist = await execCli(['project', 'list', '--json']);
		expect(plist.code).toBe(0);
		expect(plist.stdout).not.toContain(home);
		expect(JSON.parse(plist.stdout)).toEqual({
			projects: [{ id: 'atlas', readOnly: true, repositoryCount: 1 }],
		});

		const pshow = await execCli(['project', 'show', 'atlas', '--json']);
		expect(pshow.code).toBe(0);
		expect(JSON.parse(pshow.stdout)).toEqual({
			id: 'atlas',
			policyPath: atlas.policyPath,
			docsRoot: atlas.docsRoot,
			readOnly: true,
			repositories: [atlas.base],
		});

		const listed = await execCli(['list', '--workspace', atlas.base, '--json']);
		expect(listed.code).toBe(0);
		const listBody = JSON.parse(listed.stdout) as {
			docs: { path: string }[];
			totalMatched: number;
		};
		expect(listBody.totalMatched).toBe(2);
		expect(listBody.docs.map((d) => d.path)).toEqual([
			'decisions/0004-ownership.md',
			'guides/testing.md',
		]);

		const searched = await execCli(['search', 'Cartography', '--project', 'atlas', '--json']);
		expect(searched.code).toBe(0);
		const searchBody = JSON.parse(searched.stdout) as {
			query: string;
			totalMatchedFiles: number;
			results: { path: string }[];
		};
		expect(searchBody.query).toBe('Cartography');
		expect(searchBody.totalMatchedFiles).toBe(1);
		expect(searchBody.results[0]?.path).toBe('decisions/0004-ownership.md');

		const read = await execCli(['read', 'guides/testing.md', '--workspace', atlas.base, '--json']);
		expect(read.code).toBe(0);
		const readBody = JSON.parse(read.stdout) as {
			path: string;
			content: string;
			frontmatter: { title?: string };
		};
		expect(readBody.path).toBe('guides/testing.md');
		expect(readBody.frontmatter.title).toBe('Testing guide');
		expect(readBody.content).toContain('Run unit tests.');

		const adrList = await execCli(['adr', 'list', '--project', 'atlas', '--json']);
		expect(adrList.code).toBe(0);
		expect(
			(JSON.parse(adrList.stdout) as { docs: { path: string }[] }).docs.map((d) => d.path),
		).toEqual(['decisions/0004-ownership.md']);

		const adrRead = await execCli(['adr', 'read', '4', '--project', 'atlas', '--json']);
		expect(adrRead.code).toBe(0);
		expect((JSON.parse(adrRead.stdout) as { path: string }).path).toBe(
			'decisions/0004-ownership.md',
		);

		const adrNext = await execCli(['adr', 'next', '--project', 'atlas', '--json']);
		expect(adrNext.code).toBe(0);
		expect(JSON.parse(adrNext.stdout)).toEqual({
			highestNumber: '0004',
			nextNumber: '0005',
			bucketDirectory: null,
			suggestedPathPrefix: 'decisions/0005-',
		});

		const adrTemplate = await execCli([
			'adr',
			'template',
			'Use retry queue',
			'--project',
			'atlas',
			'--json',
		]);
		expect(adrTemplate.code).toBe(0);
		expect(adrTemplate.stderr).toBe('');
		expect(JSON.parse(adrTemplate.stdout)).toMatchObject({
			number: '0005',
			slug: 'use-retry-queue',
			suggestedPath: 'decisions/0005-use-retry-queue.md',
			bucketDirectory: null,
			status: 'proposed',
		});

		const policyTemplate = await execCli(['policy', 'template', '--json']);
		expect(policyTemplate.code).toBe(0);
		expect(JSON.parse(policyTemplate.stdout)).toMatchObject({
			suggestedFileName: 'lore.config.json',
		});

		const policyCheck = await execCli(['policy', 'check', '--config', atlas.policyPath, '--json']);
		expect(policyCheck.code).toBe(0);
		expect(policyCheck.stdout).not.toContain(home);
		expect(JSON.parse(policyCheck.stdout)).toMatchObject({
			valid: true,
			state: 'verified',
			totalDocs: 2,
		});

		const skillList = await execCli(['skill', 'list', '--json']);
		expect(skillList.code).toBe(0);
		expect(
			(JSON.parse(skillList.stdout) as { skills: { name: string }[] }).skills.map((s) => s.name),
		).toEqual(['onboard', 'learn', 'review']);

		const skillShow = await execCli([
			'skill',
			'show',
			'learn',
			'--focus',
			'ownership',
			'--workspace',
			atlas.base,
			'--json',
		]);
		expect(skillShow.code).toBe(0);
		const skillBody = JSON.parse(skillShow.stdout) as {
			name: string;
			focus: string | null;
			prompt: string;
		};
		expect(skillBody.name).toBe('learn');
		expect(skillBody.focus).toBe('ownership');
		expect(skillBody.prompt).toContain('Bound project context (read-only)');

		const skillTemplate = await execCli([
			'skill',
			'template',
			'review',
			'--format',
			'slash-command',
			'--workspace',
			atlas.base,
			'--json',
		]);
		expect(skillTemplate.code).toBe(0);
		expect(skillTemplate.stderr).toBe('');
		const templateBody = JSON.parse(skillTemplate.stdout) as {
			name: string;
			format: string;
			suggestedFileName: string;
			content: string;
		};
		expect(templateBody.name).toBe('review');
		expect(templateBody.format).toBe('slash-command');
		expect(templateBody.suggestedFileName).toBe('review.md');
		expect(templateBody.content).toContain('$ARGUMENTS');
		expect(templateBody.content).toContain('Bound project context (read-only)');

		const emptyProg = await execCli(['skill', 'progress', 'show', '--project', 'atlas', '--json']);
		expect(emptyProg.code).toBe(0);
		expect(JSON.parse(emptyProg.stdout)).toEqual({ projectId: 'atlas', entries: [] });
		expect(existsSync(join(directory, 'progress'))).toBe(false);

		recordProgressTopic(
			directory,
			'atlas',
			{ topic: 'ownership', status: 'completed', notes: 'Read ADR 0004' },
			() => '2026-12-19T18:00:00.000Z',
		);
		const filledProg = await execCli(['skill', 'progress', 'show', '--project', 'atlas', '--json']);
		expect(filledProg.code).toBe(0);
		expect(JSON.parse(filledProg.stdout)).toEqual({
			projectId: 'atlas',
			entries: [
				{
					topic: 'ownership',
					status: 'completed',
					updatedAt: '2026-12-19T18:00:00.000Z',
					notes: 'Read ADR 0004',
				},
			],
		});

		const statusJson = await execCli(['status', '--workspace', atlas.base, '--json']);
		expect(statusJson.code).toBe(0);
		expect(statusJson.stderr).toBe('');
		const statusBody = JSON.parse(statusJson.stdout) as {
			command: string;
			cli: { name: string; version: string };
			ok: boolean;
			binding: string;
			registry: { id: string; state: string; mode: string } | null;
			client: unknown;
			probe: { state: string; mode?: string; tools?: number };
			agreement: string;
		};
		expect(statusBody.command).toBe('status');
		expect(statusBody.cli).toEqual({ name: 'lore', version: manifest.version });
		expect(statusBody.ok).toBe(true);
		expect(statusBody.binding).toBe('verified');
		expect(statusBody.registry).toEqual({ id: 'atlas', state: 'verified', mode: 'read-only' });
		expect(statusBody.client).toBeNull();
		expect(statusBody.probe.state).toBe('available');
		expect(statusBody.probe.mode).toBe('read-only');
		expect(statusBody.probe.tools).toBe(5);
		expect(statusBody.agreement).toBe('matching');
		expect(statusJson.stdout).not.toContain(home);

		const doctorJson = await execCli(['doctor', '--config', atlas.policyPath, '--json']);
		expect(doctorJson.code).toBe(0);
		expect(doctorJson.stderr).toBe('');
		const doctorBody = JSON.parse(doctorJson.stdout) as {
			command: string;
			ok: boolean;
			checks: { level: string; label: string }[];
			totals: { PASS: number; WARN: number; FAIL: number };
		};
		expect(doctorBody.command).toBe('doctor');
		expect(doctorBody.ok).toBe(true);
		expect(doctorBody.checks.length).toBeGreaterThan(0);
		expect(doctorBody.totals.FAIL).toBe(0);
		expect(doctorBody.totals.PASS).toBeGreaterThan(0);
		expect(doctorJson.stdout).not.toContain(home);
	});

	it('emits sanitized diagnostic JSON on exit 1 failed checks while keeping exit 2 stdout empty', async () => {
		const { directory, home, config } = syntheticRegistry();
		process.env.XDG_CONFIG_HOME = config;
		initializeRegistry(directory);
		const atlas = seedAtlas(join(home, 'atlas'));
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});

		const failedStatus = await execCli(['status', '--project', 'unknown', '--json']);
		expect(failedStatus.code).toBe(1);
		expect(failedStatus.stderr.trim()).not.toBe('');
		const failedStatusBody = JSON.parse(failedStatus.stdout) as {
			command: string;
			ok: boolean;
			binding: string;
			registry: { state: string; problem: string } | null;
		};
		expect(failedStatusBody.command).toBe('status');
		expect(failedStatusBody.ok).toBe(false);
		expect(failedStatusBody.registry).toEqual({
			id: 'unknown',
			state: 'failed',
			problem: 'unknown',
		});
		expect(failedStatus.stdout).not.toContain(home);

		const failedDoctor = await execCli([
			'doctor',
			'--config',
			join(home, 'missing', 'lore.config.json'),
			'--json',
		]);
		expect(failedDoctor.code).toBe(1);
		expect(failedDoctor.stderr.trim()).not.toBe('');
		const failedDoctorBody = JSON.parse(failedDoctor.stdout) as {
			command: string;
			ok: boolean;
			totals: { PASS: number; WARN: number; FAIL: number };
		};
		expect(failedDoctorBody.command).toBe('doctor');
		expect(failedDoctorBody.ok).toBe(false);
		expect(failedDoctorBody.totals.FAIL).toBeGreaterThan(0);
		expect(failedDoctor.stdout).not.toContain(home);
	});

	it('keeps stdout empty on exit 1 denials and rejects --json with exit 2 on unsupported commands', async () => {
		const { directory, home, config } = syntheticRegistry();
		process.env.XDG_CONFIG_HOME = config;
		initializeRegistry(directory);
		const atlas = seedAtlas(join(home, 'atlas'));
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});

		for (const argv of [
			['read', 'missing.md', '--project', 'atlas', '--json'],
			['project', 'show', 'unknown', '--json'],
			['skill', 'template', 'onboard', '--project', 'unknown', '--json'],
			['skill', 'progress', 'show', '--project', 'unknown', '--json'],
		]) {
			const res = await execCli(argv);
			expect(res.code, argv.join(' ')).toBe(1);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}

		for (const argv of [
			['init', '--json'],
			['edit', '--json'],
			['discovery', 'set', 'assisted', '--json'],
			['project', 'add', 'beta', '--config', atlas.policyPath, '--json'],
			['project', 'remove', 'atlas', '--json'],
			['link', 'atlas', '--repo', atlas.base, '--json'],
			['unlink', '--repo', atlas.base, '--json'],
			['discover', '--workspace', atlas.base, '--json'],
			['skill', 'progress', 'record', 'queues', '--project', 'atlas', '--json'],
			['skill', 'progress', 'remove', 'queues', '--project', 'atlas', '--json'],
			['skill', 'progress', 'clear', '--project', 'atlas', '--json'],
			['status', '--project', 'atlas', '--workspace', atlas.base, '--json'],
			['doctor', '--workspace', atlas.base, '--json'],
			['completion', 'zsh', '--json'],
			['tui', '--project', 'atlas', '--json'],
		]) {
			const res = await execCli(argv);
			expect(res.code, argv.join(' ')).toBe(2);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	});
});
