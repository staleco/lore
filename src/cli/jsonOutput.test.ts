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
			['status', '--project', 'atlas', '--json'],
			['doctor', '--json'],
			['tui', '--project', 'atlas', '--json'],
		]) {
			const res = await execCli(argv);
			expect(res.code, argv.join(' ')).toBe(2);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	});
});
