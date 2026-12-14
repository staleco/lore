import { readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createDocumentEngine } from '../../src/core/documentEngine.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

function bind(name: 'Atlas' | 'Meridian') {
	const project = syntheticProject(name);
	const engine = createDocumentEngine(project.session);
	const shared = project.seed('notes/shared.md', `${name} only`);
	project.seed(`${engine.nextAdrNumber().suggestedPathPrefix}cache.md`, `${name} decision`);
	return { ...project, engine, shared };
}

it('keeps simultaneous sessions independent despite identical paths and decision numbers', () => {
	const { engine: atlas } = bind('Atlas');
	const { engine: meridian } = bind('Meridian');
	expect(atlas.describe()).toMatchObject({ readOnly: false, limits: { maxDocBytes: 1024 } });
	expect(meridian.describe()).toMatchObject({ readOnly: true, limits: { maxDocBytes: 512 } });
	expect(atlas.nextAdrNumber().suggestedPathPrefix).toBe('decisions/000-025/0002-');
	expect(meridian.nextAdrNumber().suggestedPathPrefix).toBe('records/001-010/002-');
	expect(atlas.read({ adrNumber: '1' }).content).toBe('Atlas decision');
	expect(meridian.read({ adrNumber: '1' }).content).toBe('Meridian decision');
	expect(atlas.list({ category: 'records' }).totalMatched).toBe(0);
	expect(meridian.search({ query: 'Atlas' }).totalMatchedFiles).toBe(0);
	expect(atlas.search({ query: 'Meridian' }).totalMatchedFiles).toBe(0);
	const path = 'notes/shared.md';
	atlas.edit({ path, target: 'only', replacement: 'updated' });
	expect(meridian.read({ path }).content).toBe('Meridian only');
	expect(atlas.read({ path }).content).toBe('Atlas updated');
});

it('blocks cross-project discovery and mutations without side effects in either tree', () => {
	const atlas = bind('Atlas');
	const meridian = bind('Meridian');
	symlinkSync(meridian.docsRoot, join(atlas.docsRoot, 'other'));
	symlinkSync(meridian.shared, join(atlas.docsRoot, 'linked.md'));
	const inventory = (root: string) => readdirSync(root, { recursive: true }).sort();
	const atlasFiles = inventory(atlas.docsRoot);
	const meridianFiles = inventory(meridian.docsRoot);
	expect(atlas.engine.describe().totalDocs).toBe(2);
	expect(atlas.engine.search({ query: 'Meridian' }).totalMatchedFiles).toBe(0);
	expect(() => atlas.engine.read({ path: 'other/notes/shared.md' })).toThrow();
	expect(() => atlas.engine.write({ path: 'other/new/doc.md', content: 'x' })).toThrow();
	expect(() =>
		atlas.engine.edit({ path: 'linked.md', target: 'only', replacement: 'x' }),
	).toThrow();
	expect(() => meridian.engine.write({ path: 'new/doc.md', content: 'x' })).toThrow('read-only');
	expect(inventory(atlas.docsRoot)).toEqual(atlasFiles);
	expect(inventory(meridian.docsRoot)).toEqual(meridianFiles);
	expect(readFileSync(meridian.shared, 'utf8')).toBe('Meridian only');
	expect(readFileSync(atlas.shared, 'utf8')).toBe('Atlas only');
});
