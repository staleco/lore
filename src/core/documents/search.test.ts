import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { searchDocuments } from './search.ts';

it('counts path-only and text matches beyond the page, clipping lines and matches per file', () => {
	const { session, seed } = syntheticProject();
	seed('a.md', '---\r\ntitle: Book\r\n---\r\nBook with a long title\r\nbook');
	seed('b.md', 'a book');
	seed('book.md', '');
	seed('private/book.md', 'book');
	const result = searchDocuments(session, { query: ' BOOK ', maxMatchesPerFile: 10 });
	expect(result.totalMatchedFiles).toBe(3);
	expect(result.results).toHaveLength(1);
	expect(result.results[0]?.matches).toEqual([
		{ lineNumber: 2, line: 'title: Book' },
		{ lineNumber: 4, line: 'Book with a long...' },
	]);
});

it('respects filters on path matches and rejects empty queries', () => {
	const { session, seed } = syntheticProject();
	seed('notes/index.md', '---\nstatus: ready\n---');
	seed('index.md', '');
	const result = searchDocuments(session, { query: 'index', category: 'notes', status: 'READY' });
	expect(result.results).toMatchObject([{ path: 'notes/index.md', matches: [] }]);
	expect(() => searchDocuments(session, { query: ' ' })).toThrow('non-empty');
});
