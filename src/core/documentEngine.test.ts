import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { createProjectSession } from '../projects/projectSession.ts';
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

it('describes and suggests flat decision paths when bucketSize is null', () => {
	const { policy, policyPath, seed } = syntheticProject();
	writeFileSync(
		policyPath,
		JSON.stringify({ ...policy, adr: { directory: 'decisions', digits: 4, bucketSize: null } }),
	);
	seed('decisions/0004-ownership.md', '# Ownership\n');
	const engine = createDocumentEngine(createProjectSession({ policyPath, readOnly: true }));
	const expected = {
		highestNumber: '0004',
		nextNumber: '0005',
		bucketDirectory: null,
		suggestedPathPrefix: 'decisions/0005-',
	};
	expect(engine.nextAdrNumber()).toEqual(expected);
	expect(engine.describe().adr).toEqual({
		directory: 'decisions',
		digits: 4,
		bucketSize: null,
		next: expected,
	});
});
