import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticWorkspace } from '../../tests/helpers/syntheticWorkspace.ts';
import { resolveProject } from './resolveProject.ts';

it('binds a separate policy checkout with both registration and launch restrictions', () => {
	const { directory, nested, tree, atlas, meridian } = syntheticWorkspace();
	const first = resolveProject(directory, nested);
	const second = resolveProject(directory, tree);
	expect(first.bind().session).toMatchObject({ docsRoot: atlas.docsRoot, readOnly: true });
	expect(first.bind(false).session.readOnly).toBe(false);
	expect(second.bind().session).toMatchObject({ docsRoot: meridian.docsRoot, readOnly: true });
	expect(() => second.bind(false)).toThrow('registered read-only');
});

it('rechecks both the original alias and checkout boundary before use', () => {
	const { home, directory, app, nested, tree } = syntheticWorkspace();
	const alias = join(home, 'active');
	symlinkSync(app, alias);
	const first = resolveProject(directory, alias);
	rmSync(alias);
	symlinkSync(tree, alias);
	expect(() => first.verify()).toThrow('resolves elsewhere');
	const second = resolveProject(directory, nested);
	mkdirSync(join(nested, '.git'));
	expect(() => second.verify()).toThrow('No project linked');
});

it('rejects changed policy roots without updating the registry or consulting other policies', () => {
	const { directory, file, app, tree, atlas, meridian } = syntheticWorkspace();
	const before = readFileSync(file);
	const selected = resolveProject(directory, app);
	writeFileSync(atlas.policyPath, JSON.stringify({ ...atlas.policy, docsRoot: meridian.docsRoot }));
	expect(() => selected.verify()).toThrow('Conflicting root');
	rmSync(atlas.policyPath);
	expect(() => selected.verify()).toThrow('Missing policy');
	expect(resolveProject(directory, tree).verify().docsRoot).toBe(meridian.docsRoot);
	expect(readFileSync(file)).toEqual(before);
});
