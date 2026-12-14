import {
	existsSync,
	linkSync,
	readdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { readDocument } from './readFile.ts';
import { writeDocument } from './writeFile.ts';

// Interleave another writer exactly at publication, without relying on scheduling or sleeps.
vi.mock(import('node:fs'), async (importOriginal) => {
	const fs = await importOriginal();
	return { ...fs, linkSync: vi.fn(fs.linkSync), renameSync: vi.fn(fs.renameSync) };
});

it('preserves a competing creator at publication and removes only its own staging file', async () => {
	const { session, docsRoot } = syntheticProject();
	const fs = await vi.importActual<{ linkSync: typeof linkSync }>('node:fs');
	vi.mocked(linkSync).mockImplementationOnce((temp, destination) => {
		writeFileSync(destination, 'winner', { flag: 'wx' });
		fs.linkSync(temp, destination);
	});
	expect(() => writeDocument(session, 'new.md', 'mine', {})).toThrow();
	expect(readFileSync(join(docsRoot, 'new.md'), 'utf8')).toBe('winner');
	expect(readdirSync(docsRoot)).toEqual(['new.md']);
});

it('cleans up staging files and keeps the original on a publication failure', () => {
	const { session, seed, docsRoot } = syntheticProject();
	const file = seed('original.md', 'current');
	vi.mocked(renameSync).mockImplementationOnce(() => {
		throw new Error('Interrupted rename');
	});
	expect(() => writeDocument(session, 'original.md', 'new', { overwrite: true })).toThrow(
		'Interrupted',
	);
	expect(readFileSync(file, 'utf8')).toBe('current');
	expect(readdirSync(docsRoot)).toEqual(['original.md']);
});

it('rejects a stale edit without losing another writer’s changes', () => {
	const { session, seed, docsRoot } = syntheticProject();
	const file = seed('note.md', 'first');
	const { stats } = readDocument(session, 'note.md');
	writeFileSync(file, 'another writer');
	expect(() => writeDocument(session, 'note.md', 'mine', { expected: stats })).toThrow('conflict');
	expect(readFileSync(file, 'utf8')).toBe('another writer');
	expect(readdirSync(docsRoot)).toEqual(['note.md']);
});

it('does not follow dangling links even with explicit overwrite', () => {
	const { base, docsRoot, session } = syntheticProject();
	const outside = join(base, 'missing.md');
	symlinkSync(outside, join(docsRoot, 'link.md'));
	expect(() => writeDocument(session, 'link.md', 'no', { overwrite: true })).toThrow();
	expect(existsSync(outside)).toBe(false);
});

it('checks permission, byte limits and exclusions before making directories', () => {
	const { session, docsRoot } = syntheticProject();
	const large = 'é'.repeat(session.policy.limits.maxDocBytes);
	const restricted = syntheticProject('Meridian');
	expect(() => writeDocument(restricted.session, 'new/x.md', 'x', {})).toThrow('read-only');
	expect(() => writeDocument(session, 'new/x.md', large, {})).toThrow('byte limit');
	expect(() => writeDocument(session, 'new/private/x.md', 'x', {})).toThrow();
	expect(readdirSync(docsRoot)).toEqual([]);
	expect(readdirSync(restricted.docsRoot)).toEqual([]);
});
