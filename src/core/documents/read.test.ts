import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { readBySelector } from './read.ts';

it('keeps metadata when slicing a decision by one-based inclusive line numbers', () => {
	const { session, seed } = syntheticProject();
	const path = 'decisions/0007-cache.md';
	seed(path, '---\r\ntitle: Cache\r\n---\r\none\r\ntwo\r\nthree');
	const range = { startLine: 4, endLine: 5 };
	const result = readBySelector(session, { adrNumber: '7', ...range });
	expect(result).toEqual({
		path,
		category: 'decisions',
		frontmatter: { title: 'Cache' },
		totalLines: 6,
		...range,
		content: 'one\ntwo',
	});
	expect(readBySelector(session, { path, ...range })).toEqual(result);
	expect(readBySelector(session, { path, endLine: 100 }).endLine).toBe(6);
});

it('rejects conflicting selectors and invalid ranges', () => {
	const { session, seed } = syntheticProject();
	const path = 'guide.md';
	seed(path, 'only line');
	expect(() => readBySelector(session, { path, adrNumber: '7' })).toThrow('exactly one');
	expect(() => readBySelector(session, { path, startLine: 2 })).toThrow('range');
	expect(() => readBySelector(session, { path, startLine: 0 })).toThrow('range');
});
