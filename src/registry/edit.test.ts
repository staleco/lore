import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { applyRegistryEdit } from './edit.ts';
import { RegistryError } from './errors.ts';
import { addProject } from './projects.ts';
import { initializeRegistry, readRegistry } from './storage.ts';
import { MAX_REGISTRY_BYTES } from './types.ts';

it('publishes valid edits atomically with mode 0600 without requiring edited paths on disk', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, repositories: [atlas.base] });
	const previous = readRegistry(directory);
	const edited = Buffer.from(
		JSON.stringify({
			schemaVersion: 1,
			discovery: 'explicit',
			projects: [
				{
					id: 'meridian',
					policyPath: '/offline/meridian/lore.config.json',
					docsRoot: '/offline/meridian/docs',
					readOnly: true,
				},
				{
					id: 'atlas',
					policyPath: atlas.policyPath,
					docsRoot: atlas.docsRoot,
					readOnly: false,
				},
			],
			repositories: [
				{ path: '/offline/meridian', projectId: 'meridian' },
				{ path: atlas.base, projectId: 'atlas' },
			],
		}),
	);
	expect(applyRegistryEdit(directory, previous, edited)).toBe(true);
	expect(statSync(file).mode & 0o777).toBe(0o600);
	expect(readRegistry(directory)).toEqual({
		schemaVersion: 1,
		discovery: 'explicit',
		projects: [
			{ id: 'atlas', policyPath: atlas.policyPath, docsRoot: atlas.docsRoot, readOnly: false },
			{
				id: 'meridian',
				policyPath: '/offline/meridian/lore.config.json',
				docsRoot: '/offline/meridian/docs',
				readOnly: true,
			},
		],
		repositories: [
			{ path: '/offline/meridian', projectId: 'meridian' },
			{ path: atlas.base, projectId: 'atlas' },
		].sort((a, b) => (a.path < b.path ? -1 : a.path === b.path ? 0 : 1)),
	});
});

it('skips rewriting and preserves file identity on a no-op edit', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, repositories: [atlas.base] });
	const previous = readRegistry(directory);
	const beforeBytes = readFileSync(file);
	const beforeInode = statSync(file).ino;
	const reformatted = Buffer.from(JSON.stringify(previous));
	expect(applyRegistryEdit(directory, previous, reformatted)).toBe(false);
	expect(statSync(file).ino).toBe(beforeInode);
	expect(readFileSync(file)).toEqual(beforeBytes);
});

it('rejects invalid JSON, schema errors, duplicate paths, overlaps and oversized input', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath, repositories: [atlas.base] });
	const previous = readRegistry(directory);
	const beforeBytes = readFileSync(file);
	const beforeInode = statSync(file).ino;
	const invalidPayloads: [Buffer, string][] = [
		[Buffer.from('{not json'), 'invalid'],
		[
			Buffer.from(JSON.stringify({ schemaVersion: 2, projects: [], repositories: [] })),
			'unsupported',
		],
		[
			Buffer.from(
				JSON.stringify({
					schemaVersion: 1,
					projects: [],
					repositories: [{ path: '/offline/orphan', projectId: 'missing' }],
				}),
			),
			'invalid',
		],
		[
			Buffer.from(
				JSON.stringify({
					schemaVersion: 1,
					projects: [
						{ id: 'atlas', policyPath: atlas.policyPath, docsRoot: atlas.docsRoot, readOnly: true },
						{
							id: 'other',
							policyPath: '/offline/other/lore.config.json',
							docsRoot: '/offline/other/docs',
							readOnly: true,
						},
					],
					repositories: [
						{ path: '/offline/shared', projectId: 'atlas' },
						{ path: '/offline/shared', projectId: 'other' },
					],
				}),
			),
			'invalid',
		],
		[
			Buffer.from(
				JSON.stringify({
					schemaVersion: 1,
					projects: [
						{
							id: 'atlas',
							policyPath: join(directory, 'policy.json'),
							docsRoot: atlas.docsRoot,
							readOnly: true,
						},
					],
					repositories: [],
				}),
			),
			'location',
		],
		[Buffer.alloc(MAX_REGISTRY_BYTES + 1, ' '), 'oversized'],
	];
	for (const [payload, problem] of invalidPayloads) {
		try {
			applyRegistryEdit(directory, previous, payload);
			expect.unreachable('expected edit rejection');
		} catch (error) {
			if (!(error instanceof RegistryError)) throw error;
			expect(error.problem).toBe(problem);
		}
	}
	expect(statSync(file).ino).toBe(beforeInode);
	expect(readFileSync(file)).toEqual(beforeBytes);
});

it('rejects saving when the live registry changed concurrently during editing', () => {
	const { directory } = syntheticRegistry();
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const snapshotBeforeEdit = readRegistry(directory);
	addProject(directory, { id: 'meridian', policyPath: meridian.policyPath });
	const staleEdit = Buffer.from(
		JSON.stringify({
			...snapshotBeforeEdit,
			projects: [{ ...snapshotBeforeEdit.projects[0], readOnly: false }],
		}),
	);
	try {
		applyRegistryEdit(directory, snapshotBeforeEdit, staleEdit);
		expect.unreachable('expected conflict');
	} catch (error) {
		if (!(error instanceof RegistryError)) throw error;
		expect(error.problem).toBe('conflict');
	}
	expect(readRegistry(directory).projects.map((project) => project.id)).toEqual([
		'atlas',
		'meridian',
	]);
});
