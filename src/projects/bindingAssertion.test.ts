import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticWorkspace } from '../../tests/helpers/syntheticWorkspace.ts';
import { bindingAssertion, matchesBinding, validAssertion } from './bindingAssertion.ts';
import { resolveProject } from './resolveProject.ts';

it('compares canonical workspaces and validated policy independent of JSON key order', () => {
	const { directory, home, nested, app, atlas } = syntheticWorkspace();
	const alias = join(home, 'alias');
	symlinkSync(nested, alias);
	const bind = (path: string) => resolveProject(directory, path).bind();
	const categories = { ...atlas.policy.categories, notes: 'Notes' };
	writeFileSync(atlas.policyPath, JSON.stringify({ ...atlas.policy, categories }));
	const expected = bindingAssertion(bind(alias));
	expect(validAssertion(expected)).toBe(true);
	expect(bindingAssertion(bind(alias))).not.toBe(expected);
	writeFileSync(
		atlas.policyPath,
		JSON.stringify({ ...atlas.policy, categories: { notes: 'Notes', ...atlas.policy.categories } }),
	);
	expect(matchesBinding(bind(nested), expected)).toBe(true);
	expect(matchesBinding(bind(app), expected)).toBe(false);
});

it('pins the registration, effective mode, ordered rules and exact filesystem identity', () => {
	const { directory, app } = syntheticWorkspace();
	const binding = resolveProject(directory, app).bind();
	const { session, project } = binding;
	const { policy } = session;
	const expected = bindingAssertion(binding);
	for (const change of [{ id: 'new-id' }, { policyPath: '/other/policy' }, { readOnly: true }]) {
		const changed = { ...binding, project: { ...project, ...change } };
		expect(matchesBinding(changed, expected)).toBe(false);
	}
	for (const change of [
		{ readOnly: false },
		{ rootDevice: session.rootDevice + 1n },
		{ rootInode: session.rootInode + 1n },
		{ docsRoot: '/other/docs' },
		{ policy: { ...policy, excludedPaths: [...policy.excludedPaths].reverse() } },
	]) {
		const changed = { ...binding, session: { ...session, ...change } };
		expect(matchesBinding(changed, expected)).toBe(false);
	}
});
