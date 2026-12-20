import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { syntheticWorkspace } from '../../tests/helpers/syntheticWorkspace.ts';
import { linkRepository, unlinkRepository } from '../registry/repositories.ts';
import { run } from './run.ts';

function workspace() {
	const fixture = syntheticWorkspace();
	vi.stubEnv('HOME', fixture.home);
	vi.stubEnv('XDG_CONFIG_HOME', fixture.config);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	return fixture;
}

function cli(...argv: string[]) {
	return run(argv, Readable.from([]), new AbortController().signal);
}

it('reads only the linked document and resolves each invocation against current links', async () => {
	const { app, nested, tree, atlas, meridian, directory } = workspace();
	const path = 'design/common.md';
	atlas.seed(path, '# Atlas\r\n\tDetails\r\n');
	meridian.seed(path, '# Meridian');
	const read = (workspacePath: string) => cli('read', path, '--workspace', workspacePath);
	expect(await read(nested)).toEqual({ code: 0, stdout: '# Atlas\n\tDetails\n', stderr: '' });
	expect(await read(tree)).toEqual({ code: 0, stdout: '# Meridian', stderr: '' });
	unlinkRepository(directory, app);
	expect(await read(nested)).toMatchObject({ code: 1, stdout: '' });
	linkRepository(directory, 'meridian', app);
	expect((await read(nested)).stdout).toBe('# Meridian');
});

it('shows bounded snippets, path-only hits and empty results for one project', async () => {
	const { app, tree, atlas, meridian } = workspace();
	atlas.seed('a.md', '# Intro\nOpen book with a long title\nsecond book');
	atlas.seed('b.md', 'book');
	atlas.seed('private/hidden.md', 'book');
	meridian.seed('notes/book.md', 'Other text');
	const search = (directory: string) => cli('search', 'BOOK', `--workspace=${directory}`);
	expect(await search(app)).toEqual({
		code: 0,
		stdout: 'a.md\n  2: Open book with a...\nShowing 1 of 2 matching files.\n',
		stderr: '',
	});
	expect(await search(tree)).toEqual({ code: 0, stdout: 'notes/book.md\n', stderr: '' });
	expect(await cli('search', 'Open book', '--workspace', tree)).toEqual({
		code: 0,
		stdout: 'No matches.\n',
		stderr: '',
	});
});

it('keeps an ambiguous workspace and an unlinked nested checkout inactive', async () => {
	const { nested, atlas, meridian, directory } = workspace();
	atlas.seed('common.md', 'secret one');
	meridian.seed('common.md', 'secret two');
	linkRepository(directory, 'meridian', nested);
	const search = () => cli('search', 'secret', '--workspace', nested);
	expect(await search()).toMatchObject({ code: 1, stdout: '' });
	unlinkRepository(directory, nested);
	mkdirSync(join(nested, '.git'));
	const denied = await search();
	expect(denied).toMatchObject({ code: 1, stdout: '' });
	expect(denied.stderr).toContain('lore link');
	expect(denied.stderr).not.toContain(nested);
	expect(denied.stderr).not.toContain('secret');
});

it('withholds earlier matches if a later document exceeds the selected policy limit', async () => {
	const { tree, meridian } = workspace();
	meridian.seed('a.md', 'secret result');
	meridian.seed('z.md', 'x'.repeat(meridian.policy.limits.maxDocBytes + 1));
	const result = await cli('search', 'secret', '--workspace', tree);
	expect(result).toMatchObject({ code: 1, stdout: '' });
	expect(result.stderr).toContain('size');
	expect(result.stderr).not.toContain('secret');
	expect(result.stderr).not.toContain(meridian.docsRoot);
});

it('rejects unsafe or unavailable reads without echoing arguments or changing data', async () => {
	const { app, atlas, meridian, file } = workspace();
	const registry = readFileSync(file);
	const source = meridian.seed('common.md', 'secret');
	symlinkSync(source, join(atlas.docsRoot, 'alias.md'));
	atlas.seed('private/hidden.md', 'secret');
	atlas.seed('large.md', 'x'.repeat(atlas.policy.limits.maxDocBytes + 1));
	for (const path of ['alias.md', 'private/hidden.md', 'large.md', 'missing.md', 'other.txt']) {
		const denied = await cli('read', path, '--workspace', app);
		expect(denied).toMatchObject({ code: 1, stdout: '' });
		expect(denied.stderr).toContain('Markdown');
		for (const value of [path, app, atlas.docsRoot, meridian.docsRoot, 'secret'])
			expect(denied.stderr).not.toContain(value);
	}
	const invalid = await cli('read', 'secret.md', '--workspace', app, '--read-write');
	expect(invalid).toMatchObject({ code: 2, stdout: '' });
	expect(invalid.stderr).not.toContain('secret');
	expect(readFileSync(file)).toEqual(registry);
	expect(readFileSync(source, 'utf8')).toBe('secret');
});

it('keeps control sequences out of displayed Markdown, paths and snippets', async () => {
	const { app, atlas } = workspace();
	const path = 'line\nbreak.md';
	atlas.seed(path, 'book\u001b[2J\n');
	expect((await cli('read', path, '--workspace', app)).stdout).toBe('book�[2J\n');
	expect((await cli('search', 'book', '--workspace', app)).stdout).toBe(
		'line�break.md\n  1: book�[2J\n',
	);
});

it('lists documents with filters, bounds and sanitized metadata via --workspace or --project', async () => {
	const { app, atlas, meridian } = workspace();
	atlas.seed(
		'decisions/0001-auth.md',
		'---\ntitle: Auth\u001b[31m Flow\nstatus: accepted\n---\nBody',
	);
	atlas.seed('decisions/0002-cache.md', '---\ntitle: Cache\nstatus: proposed\n---\nBody');
	atlas.seed('guides/intro.md', '# Intro');
	meridian.seed('records/001-api.md', '---\ntitle: API\nstatus: accepted\n---\nBody');

	expect(await cli('list', '--workspace', app)).toEqual({
		code: 0,
		stdout:
			'decisions/0001-auth.md [accepted] — Auth\uFFFD[31m Flow\ndecisions/0002-cache.md [proposed] — Cache\nShowing 2 of 3 matching documents.\n',
		stderr: '',
	});
	expect(
		await cli('list', '--category', 'decisions', '--status', 'ACCEPTED', '--project', 'atlas'),
	).toEqual({
		code: 0,
		stdout: 'decisions/0001-auth.md [accepted] — Auth\uFFFD[31m Flow\n',
		stderr: '',
	});
	expect(await cli('list', '--status', 'deprecated', '--project', 'atlas')).toEqual({
		code: 0,
		stdout: 'No documents.\n',
		stderr: '',
	});
	expect(await cli('list', '--limit', '10', '--project', 'meridian')).toEqual({
		code: 0,
		stdout: 'records/001-api.md [accepted] — API\n',
		stderr: '',
	});
});

it('lists, reads and previews ADRs using each project’s own directory and numbering rules', async () => {
	const { app, tree, atlas, meridian } = workspace();
	atlas.seed(
		'decisions/000-025/0004-ownership.md',
		'---\ntitle: Ownership\nstatus: accepted\n---\nAtlas ADR 4\n',
	);
	atlas.seed('guides/setup.md', '# Setup');
	meridian.seed(
		'records/001-010/002-storage.md',
		'---\ntitle: Storage\nstatus: proposed\n---\nMeridian ADR 2\n',
	);

	expect(await cli('adr', 'list', '--workspace', app)).toEqual({
		code: 0,
		stdout: 'decisions/000-025/0004-ownership.md [accepted] — Ownership\n',
		stderr: '',
	});
	expect(await cli('adr', 'list', '--workspace', tree)).toEqual({
		code: 0,
		stdout: 'records/001-010/002-storage.md [proposed] — Storage\n',
		stderr: '',
	});
	expect((await cli('adr', 'read', '4', '--project', 'atlas')).stdout).toContain('Atlas ADR 4');
	expect((await cli('adr', 'read', '002', '--workspace', tree)).stdout).toContain('Meridian ADR 2');
	expect(await cli('adr', 'next', '--project', 'atlas')).toEqual({
		code: 0,
		stdout:
			'Highest: 0004\nNext: 0005\nBucket: decisions/000-025\nPrefix: decisions/000-025/0005-\n',
		stderr: '',
	});

	writeFileSync(
		atlas.policyPath,
		JSON.stringify({
			...atlas.policy,
			adr: { directory: 'decisions', digits: 4, bucketSize: null },
		}),
	);
	expect(await cli('adr', 'next', '--project', 'atlas')).toEqual({
		code: 0,
		stdout: 'Highest: 0004\nNext: 0005\nPrefix: decisions/0005-\n',
		stderr: '',
	});
});

it('rejects unknown projects, missing ADRs and duplicate ADR numbers without leaking paths', async () => {
	const { atlas, meridian } = workspace();
	atlas.seed('decisions/0001-first.md', 'one');
	atlas.seed('decisions/0001-second.md', 'two');
	meridian.seed('records/999-last.md', 'last');

	const unknown = await cli('adr', 'list', '--project', 'missing');
	expect(unknown).toMatchObject({ code: 1, stdout: '' });
	expect(unknown.stderr).toContain('Unknown project');

	const notFound = await cli('adr', 'read', '99', '--project', 'atlas');
	expect(notFound).toMatchObject({ code: 1, stdout: '' });
	expect(notFound.stderr).toContain('ADR not found');
	expect(notFound.stderr).not.toContain(atlas.docsRoot);

	const duplicate = await cli('adr', 'read', '1', '--project', 'atlas');
	expect(duplicate).toMatchObject({ code: 1, stdout: '' });
	expect(duplicate.stderr).toContain('Multiple files');

	const invalidDigits = await cli('adr', 'read', '12345', '--project', 'atlas');
	expect(invalidDigits).toMatchObject({ code: 1, stdout: '' });
	expect(invalidDigits.stderr).toContain('Invalid ADR number');

	const exhausted = await cli('adr', 'next', '--project', 'meridian');
	expect(exhausted).toMatchObject({ code: 1, stdout: '' });
	expect(exhausted.stderr).toContain('exhausted');

	const exhaustedTemplate = await cli('adr', 'template', 'Retry policy', '--project', 'meridian');
	expect(exhaustedTemplate).toMatchObject({ code: 1, stdout: '' });
	expect(exhaustedTemplate.stderr).toContain('exhausted');
});

it('scaffolds numbered ADR templates read-only across bucketed and flat policies', async () => {
	const { app, atlas } = workspace();
	atlas.seed(
		'decisions/000-025/0004-ownership.md',
		'---\nnumber: "0004"\ntitle: Ownership\nstatus: accepted\n---\n',
	);

	const bucketed = await cli('adr', 'template', 'Use retry: queue & backoff', '--workspace', app);
	expect(bucketed.code).toBe(0);
	expect(bucketed.stderr).toBe('');
	expect(bucketed.stdout).toContain("number: '0005'");
	expect(bucketed.stdout).toContain('title: "Use retry: queue & backoff"');
	expect(bucketed.stdout).toContain('status: proposed');
	expect(bucketed.stdout).toContain('# Use retry: queue & backoff');
	expect(bucketed.stdout).toContain('## Context');
	expect(bucketed.stdout).toContain('## Consequences');

	writeFileSync(
		atlas.policyPath,
		JSON.stringify({
			...atlas.policy,
			adr: { directory: 'decisions', digits: 4, bucketSize: null },
		}),
	);

	const flatJson = await cli(
		'adr',
		'template',
		'Queue Retries',
		'--slug',
		'custom-retries',
		'--status',
		'accepted',
		'--project',
		'atlas',
		'--json',
	);
	expect(flatJson.code).toBe(0);
	expect(flatJson.stderr).toBe('');
	const parsed = JSON.parse(flatJson.stdout) as {
		number: string;
		slug: string;
		suggestedPath: string;
		bucketDirectory: string | null;
		status: string;
		content: string;
	};
	expect(parsed.number).toBe('0005');
	expect(parsed.slug).toBe('custom-retries');
	expect(parsed.suggestedPath).toBe('decisions/0005-custom-retries.md');
	expect(parsed.bucketDirectory).toBeNull();
	expect(parsed.status).toBe('accepted');
	expect(parsed.content).toContain("number: '0005'");
	expect(parsed.content).toContain('status: accepted');

	// Verify read-only: no files created under decisions/
	const listAfter = await cli('adr', 'list', '--project', 'atlas');
	expect(listAfter.stdout).not.toContain('0005-custom-retries.md');

	// Usage errors exit 2 with empty stdout
	for (const badArgs of [
		['adr', 'template', '--project', 'atlas'],
		['adr', 'template', '!!!', '--project', 'atlas'],
		['adr', 'template', 'Valid', '--slug', 'Bad_Slug', '--project', 'atlas'],
		['adr', 'template', 'Valid', '--status', 'bad\nstatus', '--project', 'atlas'],
	]) {
		const bad = await cli(...badArgs);
		expect(bad.code, badArgs.join(' ')).toBe(2);
		expect(bad.stdout, badArgs.join(' ')).toBe('');
	}
});
