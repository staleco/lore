import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { runRegistry } from './registry.ts';

it('returns actionable, redacted operational errors without implicit initialization', () => {
	const { directory } = syntheticRegistry();
	const missing = runRegistry({ action: 'list' }, directory);
	expect(missing).toMatchObject({ code: 1, stdout: '' });
	expect(missing.stderr).toContain('lore init');
	expect(existsSync(directory)).toBe(false);
	expect(runRegistry({ action: 'init' }, directory).code).toBe(0);
	const unknown = runRegistry({ action: 'show', id: 'atlas' }, directory);
	expect(unknown.stderr).toContain('project list');
	expect(unknown.stderr).toContain('lore project add ID --config PATH');
	expect(unknown.stderr).not.toContain(directory);
});
