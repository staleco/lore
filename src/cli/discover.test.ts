import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { syntheticPolicy } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { setDiscoveryMode } from '../registry/discovery.ts';
import { addProject, listProjects, showProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { parseCommand } from './arguments.ts';
import { runDiscover } from './discover.ts';
import { UsageError } from './options.ts';

function seedCheckout(root: string, name: 'Atlas' | 'Meridian' = 'Atlas') {
	const docsRoot = join(root, 'docs');
	mkdirSync(docsRoot, { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify({ ...syntheticPolicy(name), docsRoot: './docs' })}\n`,
	);
	return {
		base: realpathSync.native(root),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

function assistedSetup() {
	const reg = syntheticRegistry();
	initializeRegistry(reg.directory);
	setDiscoveryMode(reg.directory, 'assisted');
	return reg;
}

it('validates discover CLI arguments before any I/O', () => {
	expect(parseCommand(['discover', '--workspace', '/example/atlas'])).toEqual({
		name: 'discover',
		command: { workspace: '/example/atlas', prompt: false },
	});
	expect(
		parseCommand(['discover', '--workspace=/example/atlas', '--prompt', '--id=atlas']),
	).toEqual({
		name: 'discover',
		command: { workspace: '/example/atlas', prompt: true, id: 'atlas' },
	});
	for (const bad of [
		['discover'],
		['discover', '--workspace', 'relative'],
		['discover', '--workspace=/example/.git'],
		['discover', '--workspace=/example/atlas', '--id', 'Bad_ID'],
		['discover', '--workspace=/example/atlas', '--read-write'],
		['discover', '--workspace=/example/atlas', 'extra'],
	]) {
		expect(() => parseCommand(bad)).toThrow(UsageError);
	}
});

it('refuses discovery when preference is explicit without mutating storage', async () => {
	const { directory, file, home } = syntheticRegistry();
	const atlas = seedCheckout(join(home, 'atlas'));
	initializeRegistry(directory);
	const before = statSync(file).ino;

	const output = await runDiscover({ workspace: atlas.base, prompt: false }, { directory });
	expect(output.code).toBe(1);
	expect(output.stdout).toBe('');
	expect(output.stderr).toContain('lore discovery set assisted');
	expect(statSync(file).ino).toBe(before);
});

it('previews registerable policies, existing projects, docs-only and empty checkouts read-only', async () => {
	const { directory, file, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	const before = readFileSync(file);

	const policyPreview = await runDiscover(
		{ workspace: atlas.base, prompt: false, id: 'custom-atlas' },
		{ directory },
	);
	expect(policyPreview.code).toBe(0);
	expect(policyPreview.stdout).toContain('Suggested ID: custom-atlas');
	expect(policyPreview.stdout).toContain('Mode: read-only');
	expect(policyPreview.stdout).toContain('Next: lore project add custom-atlas --config ');
	expect(readFileSync(file)).toEqual(before);

	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const existingPreview = await runDiscover(
		{ workspace: atlas.base, prompt: false },
		{ directory },
	);
	expect(existingPreview.code).toBe(0);
	expect(existingPreview.stdout).toContain('Discovery: existing project');
	expect(existingPreview.stdout).toContain('Next: lore link atlas --repo ');

	const docsOnly = join(home, 'notes-repo');
	mkdirSync(join(docsOnly, 'docs'), { recursive: true });
	const docsPreview = await runDiscover({ workspace: docsOnly, prompt: false }, { directory });
	expect(docsPreview.code).toBe(0);
	expect(docsPreview.stdout).toContain('docs directory found without lore.config.json');

	const emptyRepo = join(home, 'empty-repo');
	mkdirSync(emptyRepo, { recursive: true });
	const nonePreview = await runDiscover({ workspace: emptyRepo, prompt: false }, { directory });
	expect(nonePreview.code).toBe(0);
	expect(nonePreview.stdout).toContain('Checkout remains unlinked.');

	const broken = join(home, 'broken-repo');
	mkdirSync(broken, { recursive: true });
	writeFileSync(join(broken, 'lore.config.json'), 'not json');
	const invalidPreview = await runDiscover({ workspace: broken, prompt: false }, { directory });
	expect(invalidPreview.code).toBe(1);
	expect(invalidPreview.stderr).toContain('Invalid lore.config.json');
});

it('refuses --prompt in a non-interactive terminal without touching the registry', async () => {
	const { directory, file, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	const before = statSync(file).ino;

	const output = await runDiscover(
		{ workspace: atlas.base, prompt: true },
		{ directory, interactive: false },
	);
	expect(output.code).toBe(1);
	expect(output.stderr).toContain('Interactive terminal required');
	expect(statSync(file).ino).toBe(before);
});

it('leaves the checkout inactive when the developer declines confirmation', async () => {
	const { directory, file, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	const before = readFileSync(file);
	const capture = vi.fn();

	const output = await runDiscover(
		{ workspace: atlas.base, prompt: true, id: 'atlas' },
		{ directory, interactive: true, confirm: async () => false, capture },
	);
	expect(capture).not.toHaveBeenCalled();
	expect(output).toEqual({
		code: 0,
		stdout: 'Declined. Checkout remains unlinked.\n',
		stderr: '',
	});
	expect(readFileSync(file)).toEqual(before);
	expect(() => resolveProject(directory, atlas.base)).toThrow('No project linked');
});

it('registers read-only and verifies binding when confirmed with --prompt', async () => {
	const { directory, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	let asked = '';
	const capture = vi.fn();

	const output = await runDiscover(
		{ workspace: atlas.base, prompt: true, id: 'atlas' },
		{
			directory,
			capture,
			interactive: true,
			confirm: async (question) => {
				asked = question;
				return true;
			},
		},
	);
	expect(asked).toContain('Register atlas (read-only)');
	expect(capture.mock.calls).toEqual([
		[{ event: 'lore_project_registered', interface: 'cli' }],
		[{ event: 'lore_repository_linked', interface: 'cli' }],
	]);
	expect(output.code).toBe(0);
	expect(output.stdout).toContain('Registered project atlas (read-only)');
	expect(listProjects(directory)).toEqual([{ id: 'atlas', count: 1, readOnly: true }]);
	expect(resolveProject(directory, atlas.base).bind(true).session.readOnly).toBe(true);
	expect(() => resolveProject(directory, atlas.base).bind(false)).toThrow('registered read-only');
});

it('links to an existing registered project when confirmed with --prompt', async () => {
	const { directory, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });

	const output = await runDiscover(
		{ workspace: atlas.base, prompt: true },
		{ directory, interactive: true, confirm: async () => true },
	);
	expect(output.code).toBe(0);
	expect(output.stdout).toContain('Linked repository to atlas');
	expect(showProject(directory, 'atlas').repositories).toEqual([atlas.base]);
});

it('handles interrupted prompts without changing the registry', async () => {
	const { directory, file, home } = assistedSetup();
	const atlas = seedCheckout(join(home, 'atlas'));
	const before = readFileSync(file);
	const controller = new AbortController();

	const output = await runDiscover(
		{ workspace: atlas.base, prompt: true, id: 'atlas' },
		{
			directory,
			interactive: true,
			signal: controller.signal,
			confirm: async () => {
				controller.abort();
				throw new Error('aborted');
			},
		},
	);
	expect(output).toEqual({ code: 1, stdout: '', stderr: 'Discovery interrupted.\n' });
	expect(readFileSync(file)).toEqual(before);
});
