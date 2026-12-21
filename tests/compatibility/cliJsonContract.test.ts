import { expect, it } from 'vitest';
import { addProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

function atlasFixture() {
	const { home, directory } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	atlas.seed('guide.md', '---\ntitle: Guide\nstatus: active\n---\nAtlas sentinel.\n');
	atlas.seed(
		'decisions/0000-0024/0001-baseline.md',
		'---\nnumber: "0001"\ntitle: Baseline\nstatus: accepted\n---\nDecision body.\n',
	);
	initializeRegistry(directory);
	addProject(directory, {
		id: 'atlas',
		policyPath: atlas.policyPath,
		repositories: [atlas.base],
	});
	return { home, atlas };
}

async function jsonObject(home: string, argv: string[]) {
	const result = await cliProcess(home, argv);
	expect(result.code, argv.join(' ')).toBe(0);
	expect(result.stderr, argv.join(' ')).toBe('');
	return JSON.parse(result.stdout) as Record<string, unknown>;
}

it('freezes exact top-level --json keys across stable read-only commands', async () => {
	const { home, atlas } = atlasFixture();
	const cases: [string[], string[]][] = [
		[
			['version', '--json'],
			['name', 'version'],
		],
		[
			['list', '--workspace', atlas.base, '--json'],
			['docs', 'returned', 'totalMatched'],
		],
		[
			['search', 'sentinel', '--workspace', atlas.base, '--json'],
			['query', 'results', 'totalMatchedFiles'],
		],
		[
			['read', 'guide.md', '--workspace', atlas.base, '--json'],
			['category', 'content', 'endLine', 'frontmatter', 'path', 'startLine', 'totalLines'],
		],
		[
			['adr', 'next', '--workspace', atlas.base, '--json'],
			['bucketDirectory', 'highestNumber', 'nextNumber', 'suggestedPathPrefix'],
		],
		[
			['adr', 'template', 'Retry policy', '--workspace', atlas.base, '--json'],
			['bucketDirectory', 'content', 'date', 'number', 'slug', 'status', 'suggestedPath', 'title'],
		],
		[
			['docs', 'check', '--project', 'atlas', '--json'],
			['findings', 'ok', 'totalDocs', 'totals', 'truncated'],
		],
		[
			['policy', 'template', '--json'],
			['policy', 'suggestedFileName'],
		],
		[
			['policy', 'check', '--config', atlas.policyPath, '--json'],
			[
				'adr',
				'allowedExtensions',
				'categories',
				'conventionsCount',
				'excludedPathsCount',
				'state',
				'totalDocs',
				'valid',
			],
		],
		[['discovery', '--json'], ['discovery']],
		[['project', 'list', '--json'], ['projects']],
		[
			['project', 'show', 'atlas', '--json'],
			['docsRoot', 'id', 'policyPath', 'readOnly', 'repositories'],
		],
		[['skill', 'list', '--json'], ['skills']],
		[
			['skill', 'show', 'onboard', '--workspace', atlas.base, '--json'],
			['focus', 'name', 'prompt', 'summary'],
		],
		[
			['skill', 'template', 'review', '--workspace', atlas.base, '--json'],
			['content', 'format', 'name', 'suggestedFileName'],
		],
		[
			['skill', 'progress', 'show', '--project', 'atlas', '--json'],
			['entries', 'projectId'],
		],
		[
			['status', '--workspace', atlas.base, '--json'],
			[
				'agreement',
				'binding',
				'cli',
				'client',
				'command',
				'installation',
				'ok',
				'probe',
				'registry',
			],
		],
		[
			['doctor', '--config', atlas.policyPath, '--json'],
			[
				'agreement',
				'binding',
				'checks',
				'cli',
				'client',
				'command',
				'installation',
				'ok',
				'probe',
				'registry',
				'totals',
			],
		],
	];

	await Promise.all(
		cases.map(async ([argv, keys]) => {
			const body = await jsonObject(home, argv);
			expect(Object.keys(body).sort(), argv.join(' ')).toEqual(keys);
		}),
	);
}, 60_000);

it('freezes completed failing docs check JSON on exit 1 with sanitized findings', async () => {
	const { home } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	atlas.seed('guide.md', '# Guide\n\nBroken [missing](missing.md).\n');

	const result = await cliProcess(home, ['docs', 'check', '--config', atlas.policyPath, '--json']);
	expect(result.code).toBe(1);
	expect(result.stderr).toBe('Documentation check found 1 error(s).\n');
	expect(result.stdout).not.toContain(home);

	const body = JSON.parse(result.stdout) as Record<string, unknown> & {
		findings: Record<string, unknown>[];
	};
	expect(Object.keys(body).sort()).toEqual(['findings', 'ok', 'totalDocs', 'totals', 'truncated']);
	expect(body).toMatchObject({
		ok: false,
		totalDocs: 1,
		truncated: false,
		totals: { errors: 1, warnings: 0 },
	});
	expect(body.findings).toHaveLength(1);
	expect(Object.keys(body.findings[0] ?? {}).sort()).toEqual([
		'code',
		'line',
		'message',
		'path',
		'severity',
		'target',
	]);
	expect(body.findings[0]).toMatchObject({
		severity: 'error',
		code: 'broken-link',
		path: 'guide.md',
		line: 3,
		target: 'missing.md',
	});
});
