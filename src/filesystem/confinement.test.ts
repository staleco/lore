import { linkSync, mkdirSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { documentPaths, locate } from './confinement.ts';

it.each([
	'/absolute.md',
	'C:\\data.md',
	'../escape.md',
	'notes/../local.md',
	'x//y.md',
	'.hidden/a.md',
	'a/.secret.md',
	'a\0.md',
	'a.json',
	'private/n.md',
	'a/private/n.md',
	'notes/scratch/n.md',
])('rejects unsafe segments before creating any parent: %s', (path) => {
	const { docsRoot, session } = syntheticProject();
	expect(() => locate(session, path, true)).toThrow();
	expect(readdirSync(docsRoot)).toEqual([]);
});

it('excludes file and directory aliases, including links to excluded or missing files', () => {
	const { base, docsRoot, seed, session } = syntheticProject();
	const hidden = seed('private/hidden.md', 'hidden');
	const sibling = join(base, 'docs-other');
	mkdirSync(sibling);
	writeFileSync(join(sibling, 'external.md'), 'other');
	symlinkSync(sibling, join(docsRoot, 'alias'));
	symlinkSync(hidden, join(docsRoot, 'hidden.md'));
	symlinkSync(join(sibling, 'missing.md'), join(docsRoot, 'broken.md'));
	linkSync(hidden, join(docsRoot, 'hard.md'));
	expect([...documentPaths(session)]).toEqual([]);
	expect(() => locate(session, 'alias/external.md')).toThrow();
	expect(() => locate(session, 'hidden.md')).toThrow();
	expect(() => locate(session, 'hard.md')).toThrow();
	expect(() => locate(session, 'broken.md', true)).toThrow();
});

it('refuses a replacement directory at the previously bound root', () => {
	const { docsRoot, base, session, seed } = syntheticProject();
	renameSync(docsRoot, join(base, 'previous'));
	seed('new.md', 'different project');
	expect(() => [...documentPaths(session)]).toThrow('root changed');
	expect(() => locate(session, 'new.md')).toThrow('root changed');
});
