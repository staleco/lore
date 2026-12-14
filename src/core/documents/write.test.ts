import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { write } from './write.ts';

it('creates nested files exclusively and replaces only with consent', () => {
	const { session, docsRoot } = syntheticProject();
	const path = 'guides/quick.md';
	const file = join(docsRoot, path);
	expect(write(session, { path, content: 'π' })).toEqual({ path, created: true, bytesWritten: 2 });
	const originalMode = statSync(file).mode;
	expect(() => write(session, { path, content: 'lost' })).toThrow('already exists');
	expect(readFileSync(file, 'utf8')).toBe('π');
	expect(write(session, { path, content: '', overwrite: true })).toEqual({
		path,
		created: false,
		bytesWritten: 0,
	});
	expect(readFileSync(file, 'utf8')).toBe('');
	expect(statSync(file).mode).toBe(originalMode);
	expect(readdirSync(join(docsRoot, 'guides'))).toEqual(['quick.md']);
});
