import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticPolicy, syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { setDiscoveryMode } from '../registry/discovery.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { discoverWorkspace } from './discoverWorkspace.ts';

function seedRootPolicy(base: string, name: 'Atlas' | 'Meridian' = 'Atlas') {
	const docsRoot = join(base, 'docs');
	mkdirSync(docsRoot, { recursive: true });
	const policyPath = join(base, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify({ ...syntheticPolicy(name), docsRoot: './docs' })}\n`,
	);
	return {
		base: realpathSync.native(base),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

function setupAssisted() {
	const reg = syntheticRegistry();
	initializeRegistry(reg.directory);
	setDiscoveryMode(reg.directory, 'assisted');
	return reg;
}

it('returns disabled without inspecting the workspace when discovery is explicit', () => {
	const { directory, home } = syntheticRegistry();
	initializeRegistry(directory);
	expect(discoverWorkspace(directory, join(home, 'nonexistent'))).toEqual({
		state: 'disabled',
		mode: 'explicit',
	});
});

it('reports linked workspaces without suggesting re-registration', () => {
	const { directory } = setupAssisted();
	const atlas = syntheticProject();
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, repositories: [atlas.base] });

	expect(discoverWorkspace(directory, atlas.base)).toEqual({
		state: 'linked',
		projectId: 'atlas',
		workspace: atlas.base,
	});
});

it('discovers a registerable policy from a nested directory inside a .git checkout', () => {
	const { directory, home } = setupAssisted();
	const checkout = seedRootPolicy(join(home, 'Atlas App'));
	mkdirSync(join(checkout.base, '.git'));
	const nested = join(checkout.base, 'packages', 'web');
	mkdirSync(nested, { recursive: true });

	const result = discoverWorkspace(directory, nested);
	expect(result).toEqual({
		state: 'registerable-policy',
		checkoutRoot: checkout.base,
		policyPath: checkout.policyPath,
		docsRoot: checkout.docsRoot,
		suggestedId: 'atlas-app',
	});
});

it('matches an already-registered policy and suggests linking instead of duplicate registration', () => {
	const { directory, home } = setupAssisted();
	const checkout = seedRootPolicy(join(home, 'atlas-repo'));
	addProject(directory, { id: 'atlas', policyPath: checkout.policyPath });

	expect(discoverWorkspace(directory, checkout.base)).toEqual({
		state: 'existing-project',
		checkoutRoot: checkout.base,
		projectId: 'atlas',
		policyPath: checkout.policyPath,
		docsRoot: checkout.docsRoot,
	});
});

it('disambiguates suggested IDs when the checkout directory name is already taken', () => {
	const { directory, home } = setupAssisted();
	const existing = syntheticProject();
	const second = seedRootPolicy(join(home, 'atlas'));
	addProject(directory, { id: 'atlas', policyPath: existing.policyPath });

	expect(discoverWorkspace(directory, second.base)).toEqual({
		state: 'registerable-policy',
		checkoutRoot: second.base,
		policyPath: second.policyPath,
		docsRoot: second.docsRoot,
		suggestedId: 'atlas-2',
	});
});

it('reports docs-only checkouts without scanning inside docs/ and ignores symlinked docs/', () => {
	const { directory, home } = setupAssisted();
	const atlas = syntheticProject();
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });

	const candidate = join(home, 'service-a');
	mkdirSync(join(candidate, 'docs'), { recursive: true });
	expect(discoverWorkspace(directory, candidate)).toEqual({
		state: 'docs-only',
		checkoutRoot: realpathSync.native(candidate),
		docsDir: realpathSync.native(join(candidate, 'docs')),
		registeredProjectIds: ['atlas'],
	});

	const symlinked = join(home, 'service-symlink');
	mkdirSync(symlinked, { recursive: true });
	symlinkSync(join(candidate, 'docs'), join(symlinked, 'docs'));
	expect(discoverWorkspace(directory, symlinked)).toEqual({
		state: 'none',
		checkoutRoot: realpathSync.native(symlinked),
	});
});

it('reports invalid-policy for malformed or symlinked lore.config.json without throwing raw JSON', () => {
	const { directory, home } = setupAssisted();
	const broken = join(home, 'broken');
	mkdirSync(broken, { recursive: true });
	writeFileSync(join(broken, 'lore.config.json'), '{not-json');
	expect(discoverWorkspace(directory, broken)).toEqual({
		state: 'invalid-policy',
		checkoutRoot: realpathSync.native(broken),
	});

	const atlas = syntheticProject();
	const linkedPolicy = join(home, 'linked-policy');
	mkdirSync(linkedPolicy, { recursive: true });
	symlinkSync(atlas.policyPath, join(linkedPolicy, 'lore.config.json'));
	expect(discoverWorkspace(directory, linkedPolicy)).toEqual({
		state: 'invalid-policy',
		checkoutRoot: realpathSync.native(linkedPolicy),
	});
});

it('does not leak a linked parent checkout across an unlinked nested .git boundary', () => {
	const { directory } = setupAssisted();
	const parent = syntheticProject('Atlas');
	const child = join(parent.base, 'subrepo');
	mkdirSync(join(child, '.git'), { recursive: true });
	mkdirSync(join(child, 'docs'), { recursive: true });
	addProject(directory, {
		id: 'parent',
		policyPath: parent.policyPath,
		repositories: [parent.base],
	});

	expect(discoverWorkspace(directory, child)).toEqual({
		state: 'docs-only',
		checkoutRoot: realpathSync.native(child),
		docsDir: realpathSync.native(join(child, 'docs')),
		registeredProjectIds: ['parent'],
	});
});

it('fails closed on ambiguous mappings and registry-overlapping paths', () => {
	const { directory, home } = setupAssisted();
	const a = syntheticProject('Atlas');
	const b = syntheticProject('Meridian');
	const outer = join(home, 'outer');
	const inner = join(outer, 'inner');
	mkdirSync(inner, { recursive: true });
	addProject(directory, { id: 'alpha', policyPath: a.policyPath, repositories: [outer] });
	addProject(directory, { id: 'beta', policyPath: b.policyPath, repositories: [inner] });

	expect(() => discoverWorkspace(directory, inner)).toThrow('Conflicting workspace mappings');
	expect(() => discoverWorkspace(directory, directory)).toThrow('outside repositories');
});
