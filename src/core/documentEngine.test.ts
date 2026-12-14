import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { createDocumentEngine } from './documentEngine.ts';

it('discovers new decisions and subsequent edits within the same bound engine', () => {
	const { session } = syntheticProject();
	const engine = createDocumentEngine(session);
	const path = `${engine.nextAdrNumber().suggestedPathPrefix}storage.md`;
	engine.write({ path, content: '---\nstatus: proposed\n---\nLocal files' });
	engine.edit({ path, target: 'proposed', replacement: 'accepted' });
	expect(engine.describe().adr.next).toEqual(engine.nextAdrNumber());
	expect(engine.list({ status: 'accepted' }).docs[0]?.path).toBe(path);
	expect(engine.search({ query: 'proposed' }).totalMatchedFiles).toBe(0);
	expect(engine.read({ adrNumber: '1' }).frontmatter.status).toBe('accepted');
});

it('denies both mutations even if a caller invokes them directly on a restricted engine', () => {
	const { session, seed } = syntheticProject('Meridian');
	const engine = createDocumentEngine(session);
	const path = 'read.md';
	const file = seed(path, 'original');
	expect(() => engine.edit({ path, target: 'original', replacement: 'x' })).toThrow('read-only');
	expect(() => engine.write({ path, content: 'changed', overwrite: true })).toThrow('read-only');
	expect(readFileSync(file, 'utf8')).toBe('original');
});
