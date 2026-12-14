import { renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { resolveRegisteredBinding } from './bindings.ts';
import { addProject } from './projects.ts';
import { initializeRegistry } from './storage.ts';

it('revalidates the recorded root even if add had no independent root assertion', () => {
	const { directory } = syntheticRegistry();
	const { policyPath, policy, docsRoot } = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath, readOnly: false });
	const selected = resolveRegisteredBinding(directory, 'atlas');
	expect(selected.verify()).toEqual({ policyPath, docsRoot });
	expect(selected.project.readOnly).toBe(false);
	writeFileSync(policyPath, JSON.stringify({ ...policy, docsRoot: other.docsRoot }));
	expect(selected.verify).toThrow('Conflicting root');
});

it.each(['policyPath', 'docsRoot'] as const)(
	'denies a changed canonical %s before discovery',
	(key) => {
		const { directory } = syntheticRegistry();
		const project = syntheticProject();
		const other = syntheticProject('Meridian');
		initializeRegistry(directory);
		addProject(directory, { id: 'atlas', policyPath: project.policyPath });
		renameSync(project[key], join(project.base, 'moved'));
		symlinkSync(other[key], project[key]);
		expect(resolveRegisteredBinding(directory, 'atlas').verify).toThrow('resolves elsewhere');
	},
);

it('refuses registry storage within the served tree', () => {
	const { docsRoot, policyPath } = syntheticProject();
	const directory = join(docsRoot, 'lore');
	initializeRegistry(directory);
	expect(() => addProject(directory, { id: 'atlas', policyPath })).toThrow('outside repositories');
});
