import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import type { ProductEvent } from '../telemetry/events.ts';
import { runRegistry } from './registry.ts';

it('counts only committed changes, including later links added via project add', () => {
	const { directory } = syntheticRegistry();
	const { policyPath, base } = syntheticProject();
	const events: ProductEvent[] = [];
	const capture = (event: ProductEvent) => events.push(event);
	const add = { action: 'add', id: 'atlas', policyPath, readOnly: true } as const;
	runRegistry({ action: 'init', registryOnly: true }, directory);
	for (const repositories of [[], [base], [base]]) {
		expect(runRegistry({ ...add, repositories }, directory, capture).code).toBe(0);
	}
	const conflict = { ...add, repositories: [], readOnly: false };
	expect(runRegistry(conflict, directory, capture).code).toBe(1);
	expect(events).toEqual([
		{ event: 'lore_project_registered', interface: 'cli' },
		{ event: 'lore_repository_linked', interface: 'cli' },
	]);
});

it('returns actionable, redacted operational errors without implicit initialization', () => {
	const { directory } = syntheticRegistry();
	const missing = runRegistry({ action: 'list' }, directory);
	expect(missing).toMatchObject({ code: 1, stdout: '' });
	expect(missing.stderr).toContain('lore init');
	expect(existsSync(directory)).toBe(false);
	expect(runRegistry({ action: 'init', registryOnly: true }, directory).code).toBe(0);
	const unknown = runRegistry({ action: 'show', id: 'atlas' }, directory);
	expect(unknown.stderr).toContain('project list');
	expect(unknown.stderr).toContain('lore project add ID --config PATH');
	expect(unknown.stderr).not.toContain(directory);
});

it('reads and updates the discovery preference through registry commands', () => {
	const { directory } = syntheticRegistry();
	expect(runRegistry({ action: 'init', registryOnly: true }, directory).code).toBe(0);
	expect(runRegistry({ action: 'discovery-get' }, directory)).toEqual({
		code: 0,
		stdout: 'Discovery: explicit\n',
		stderr: '',
	});
	expect(runRegistry({ action: 'discovery-set', mode: 'assisted' }, directory)).toEqual({
		code: 0,
		stdout: 'Discovery preference set to assisted.\n',
		stderr: '',
	});
	expect(runRegistry({ action: 'discovery-set', mode: 'assisted' }, directory)).toEqual({
		code: 0,
		stdout: 'Discovery preference already assisted.\n',
		stderr: '',
	});
	expect(runRegistry({ action: 'discovery-get' }, directory)).toEqual({
		code: 0,
		stdout: 'Discovery: assisted\n',
		stderr: '',
	});
});
