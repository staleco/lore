import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { repositoryPath, separate } from './paths.ts';

it('distinguishes equal-prefix siblings from containment in either direction', () => {
	expect(() => separate('/work/config', '/work/config-app')).not.toThrow();
	expect(() => separate('/work/config', '/work')).toThrow();
	expect(() => separate('/work/config', '/work/config/repos')).toThrow();
});

it('canonicalizes aliases and accepts only exact absolute stale paths', () => {
	const { base, docsRoot, policyPath } = syntheticProject();
	const alias = join(base, 'alias');
	symlinkSync(docsRoot, alias);
	expect(repositoryPath(alias)).toBe(docsRoot);
	expect(() => repositoryPath(policyPath)).toThrow();
	const missing = join(base, 'missing');
	expect(() => repositoryPath(missing)).toThrow();
	expect(repositoryPath(missing, true)).toBe(missing);
	expect(() => repositoryPath(`${missing}/../other`, true)).toThrow();
});
