import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { listDocuments } from './list.ts';

it('counts the entire result while limiting retained, sorted metadata', () => {
	const { session, seed } = syntheticProject();
	seed('d.md', '');
	seed('c.md', '');
	seed('a.md', '');
	seed('b.md', '');
	expect(listDocuments(session)).toMatchObject({ totalMatched: 4, returned: 2 });
	const page = listDocuments(session, { limit: 100 });
	expect(page.docs.map(({ path }) => path)).toEqual(['a.md', 'b.md', 'c.md']);
	expect(() => listDocuments(session, { limit: 0 })).toThrow('limit');
});

it('combines category and status filters case-insensitively', () => {
	const { session, seed } = syntheticProject();
	const header = '---\nstatus: Proposed\n---';
	seed('draft.md', header);
	seed('notes/ready.md', '');
	seed('notes/draft.md', header);
	const result = listDocuments(session, { category: 'NOTES', status: 'proposed' });
	expect(result.totalMatched).toBe(1);
	expect(result.docs[0]).toEqual({
		path: 'notes/draft.md',
		category: 'notes',
		frontmatter: { status: 'Proposed' },
	});
});
