import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { editDocument } from './edit.ts';

it('requires explicit consent for multiple matches and treats replacements literally', () => {
	const { session, seed } = syntheticProject();
	const path = 'notes.md';
	const file = seed(path, 'word\r\nword');
	const options = { path, target: 'word', replacement: '$&' };
	expect(() => editDocument(session, options)).toThrow('matched 2 times');
	expect(readFileSync(file, 'utf8')).toBe('word\r\nword');
	expect(editDocument(session, { ...options, replaceAll: true })).toEqual({
		path,
		replacements: 2,
	});
	expect(readFileSync(file, 'utf8')).toBe('$&\r\n$&');
});

it('leaves the original intact on missing, empty or oversized edits', () => {
	const { session, seed } = syntheticProject();
	const path = 'draft.md';
	const file = seed(path, 'aabb');
	const edit = (target: string, replacement = '') =>
		editDocument(session, { path, target, replacement, replaceAll: true });
	expect(() => edit('missing')).toThrow('not found');
	expect(() => edit('')).toThrow('non-empty');
	expect(() => edit('a', 'é'.repeat(256))).toThrow('byte limit');
	expect(readFileSync(file, 'utf8')).toBe('aabb');
	expect(edit('aa').replacements).toBe(1);
	expect(readFileSync(file, 'utf8')).toBe('bb');
});
