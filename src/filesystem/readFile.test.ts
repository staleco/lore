import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { readDocument } from './readFile.ts';

it('reads an exact UTF-8 byte budget and rejects an additional byte', () => {
	const { session, seed } = syntheticProject();
	const content = 'é'.repeat(session.policy.limits.maxDocBytes / 2);
	seed('at.md', content);
	seed('over.md', `${content}!`);
	expect(readDocument(session, 'at.md').content).toBe(content);
	expect(() => readDocument(session, 'over.md')).toThrow('byte limit');
});

it('distinguishes an empty document from a missing file', () => {
	const { session, seed } = syntheticProject();
	seed('empty.md', '');
	expect(readDocument(session, 'empty.md').content).toBe('');
	expect(() => readDocument(session, 'absent.md')).toThrow('not found');
});

it('refuses lossy decoding before an edit could corrupt invalid UTF-8 bytes', () => {
	const { session, seed } = syntheticProject();
	writeFileSync(seed('invalid.md', ''), Buffer.from([0xff]));
	expect(() => readDocument(session, 'invalid.md')).toThrow('Invalid UTF-8');
});
