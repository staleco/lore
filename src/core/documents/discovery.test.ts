import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { describeDocuments } from './describe.ts';

it('discovers live categories without exposing hidden, excluded or non-Markdown entries', () => {
	const { session, seed } = syntheticProject();
	seed('README.md', '');
	seed('private/hidden.md', '');
	seed('.config/hidden.md', '');
	seed('project.json', '');
	expect(describeDocuments(session).totalDocs).toBe(1);
	seed('decisions/0003-storage.md', '');
	seed('notes/plans/note.MD', '');
	seed('notes/scratch/draft.md', '');
	expect(describeDocuments(session)).toMatchObject({
		totalDocs: 3,
		adr: { next: { nextNumber: '0004' } },
		categories: [
			{ name: 'decisions', docCount: 1, description: 'Atlas choices' },
			{ name: 'notes', docCount: 1, description: null },
			{ name: 'root', docCount: 1, description: null },
		],
	});
});
