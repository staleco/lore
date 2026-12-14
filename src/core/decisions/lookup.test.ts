import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { lookupDecision, nextAdrNumber } from './lookup.ts';

it('matches only eligible filenames, including decisions in subdirectories', () => {
	const { session, seed } = syntheticProject();
	seed('decisions/000-025/0005-entry.md', '---\nnumber: 0060\n---');
	seed('decisions/private/0009-ignored.md', '');
	seed('other/0050-something.md', '');
	expect(lookupDecision(session, '5')).toBe('decisions/000-025/0005-entry.md');
	expect(nextAdrNumber(session).nextNumber).toBe('0006');
	expect(() => lookupDecision(session, '9')).toThrow('not found');
	expect(() => lookupDecision(session, '00005')).toThrow('Invalid');
});

it('rejects duplicate IDs rather than choosing one by traversal order', () => {
	const { session, seed } = syntheticProject();
	seed('decisions/0001-first.md', '');
	seed('decisions/0001-second.md', '');
	expect(() => lookupDecision(session, '0001')).toThrow('Multiple');
});
