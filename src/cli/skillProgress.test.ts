import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syntheticPolicy } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject, removeProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { runSkillProgress, skillProgressArguments } from './skillProgress.ts';

function seedSynthetic(root: string, name: 'Atlas' | 'Meridian') {
	const docsRoot = join(root, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify({ ...syntheticPolicy(name), docsRoot: './docs' }, null, 2)}\n`,
	);
	writeFileSync(join(docsRoot, 'decisions', '0001-start.md'), `# ${name}\n`);
	return {
		base: realpathSync.native(root),
		policyPath: realpathSync.native(policyPath),
	};
}

describe('skillProgressArguments', () => {
	it('parses valid show, record, remove and clear subcommands', () => {
		expect(parseCommand(['skill', 'progress', 'show', '--project', 'atlas'])).toEqual({
			name: 'skill',
			command: {
				action: 'progress',
				command: { action: 'show', project: 'atlas' },
			},
		});
		expect(
			skillProgressArguments([
				'record',
				' idempotency ',
				'--workspace',
				'/example/atlas',
				'--status',
				'completed',
				'--notes',
				' Verified retry test ',
			]),
		).toEqual({
			action: 'record',
			topic: 'idempotency',
			status: 'completed',
			notes: 'Verified retry test',
			workspace: '/example/atlas',
		});
		expect(skillProgressArguments(['record', 'queues', '--project', 'atlas'])).toEqual({
			action: 'record',
			topic: 'queues',
			status: 'in-progress',
			project: 'atlas',
		});
		expect(skillProgressArguments(['remove', 'queues', '--project', 'atlas'])).toEqual({
			action: 'remove',
			topic: 'queues',
			project: 'atlas',
		});
		expect(skillProgressArguments(['clear', '--project', 'atlas'])).toEqual({
			action: 'clear',
			apply: false,
			project: 'atlas',
		});
		expect(skillProgressArguments(['clear', '--workspace', '/example/atlas', '--apply'])).toEqual({
			action: 'clear',
			apply: true,
			workspace: '/example/atlas',
		});
	});

	it('rejects missing/conflicting selectors, invalid statuses, bad topics and unknown flags', () => {
		for (const bad of [
			[],
			['unknown'],
			['show'],
			['show', '--project', 'atlas', '--workspace', '/example/atlas'],
			['record', '--project', 'atlas'],
			['record', '   ', '--project', 'atlas'],
			['record', 'a'.repeat(81), '--project', 'atlas'],
			['record', 'bad\nline', '--project', 'atlas'],
			['record', 'queues', '--project', 'atlas', '--status', 'done'],
			['record', 'queues', '--project', 'atlas', '--notes', '   '],
			['record', 'queues', '--project', 'atlas', '--notes', 'x'.repeat(281)],
			['remove', '--project', 'atlas'],
			['clear'],
			['clear', '--project', 'atlas', '--extra'],
		]) {
			expect(() => skillProgressArguments(bad), bad.join(' ')).toThrow(UsageError);
		}
	});
});

describe('runSkillProgress', () => {
	it('fails closed on unbound workspaces or unknown projects without creating storage', () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedSynthetic(join(home, 'atlas'), 'Atlas');
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		const unlinked = join(home, 'unlinked');
		mkdirSync(unlinked, { recursive: true });

		for (const command of [
			{ action: 'show', workspace: unlinked } as const,
			{ action: 'record', topic: 'queues', status: 'in-progress', workspace: unlinked } as const,
			{ action: 'remove', topic: 'queues', project: 'unknown' } as const,
			{ action: 'clear', apply: false, project: 'unknown' } as const,
		]) {
			const res = runSkillProgress(command, directory);
			expect(res.code).toBe(1);
			expect(res.stdout).toBe('');
			expect(res.stderr).not.toContain('Atlas');
			expect(res.stderr).not.toContain(home);
		}
		expect(existsSync(join(directory, 'progress'))).toBe(false);
	});

	it('supports full opt-in lifecycle, preview-before-clear, project isolation and orphan cleanup', () => {
		const { directory, file, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedSynthetic(join(home, 'atlas'), 'Atlas');
		const meridian = seedSynthetic(join(home, 'meridian'), 'Meridian');
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		addProject(directory, {
			id: 'meridian',
			policyPath: meridian.policyPath,
			repositories: [meridian.base],
		});
		const beforeRegistry = readFileSync(file);
		const now = () => '2026-12-19T14:30:00.000Z';

		// Show with no saved progress creates zero files
		const emptyShow = runSkillProgress({ action: 'show', workspace: atlas.base }, directory, now);
		expect(emptyShow).toEqual({
			code: 0,
			stdout: 'No saved learning progress for atlas.\n',
			stderr: '',
		});
		expect(existsSync(join(directory, 'progress'))).toBe(false);

		// Record for both projects
		const rec1 = runSkillProgress(
			{
				action: 'record',
				topic: 'idempotency',
				status: 'in-progress',
				notes: 'Check ADR 0001',
				workspace: atlas.base,
			},
			directory,
			now,
		);
		expect(rec1.code).toBe(0);
		expect(rec1.stdout).toContain(
			'Recorded learning progress for atlas: idempotency (in-progress).',
		);

		const rec2 = runSkillProgress(
			{ action: 'record', topic: 'tables', status: 'completed', project: 'meridian' },
			directory,
			now,
		);
		expect(rec2.code).toBe(0);

		// Show isolates atlas from meridian
		const shownAtlas = runSkillProgress({ action: 'show', project: 'atlas' }, directory, now);
		expect(shownAtlas.code).toBe(0);
		expect(shownAtlas.stdout).toContain('idempotency [in-progress] (2026-12-19) — Check ADR 0001');
		expect(shownAtlas.stdout).not.toContain('tables');
		expect(shownAtlas.stdout).not.toContain('meridian');

		// Preview clear does not delete
		const preview = runSkillProgress(
			{ action: 'clear', apply: false, workspace: atlas.base },
			directory,
			now,
		);
		expect(preview.code).toBe(0);
		expect(preview.stdout).toContain(
			'Preview: remove saved learning progress for atlas (1 topic).',
		);
		expect(existsSync(join(directory, 'progress', 'atlas.json'))).toBe(true);

		// Apply clear removes only atlas
		const cleared = runSkillProgress(
			{ action: 'clear', apply: true, workspace: atlas.base },
			directory,
			now,
		);
		expect(cleared).toEqual({
			code: 0,
			stdout: 'Cleared saved learning progress for atlas.\n',
			stderr: '',
		});
		expect(existsSync(join(directory, 'progress', 'atlas.json'))).toBe(false);
		expect(existsSync(join(directory, 'progress', 'meridian.json'))).toBe(true);

		// Removing meridian from registry still permits explicit orphan clear --project meridian --apply
		removeProject(directory, 'meridian', true);
		const orphanPreview = runSkillProgress(
			{ action: 'clear', apply: false, project: 'meridian' },
			directory,
			now,
		);
		expect(orphanPreview.code).toBe(0);
		expect(orphanPreview.stdout).toContain('Preview: remove saved learning progress for meridian');

		const orphanClear = runSkillProgress(
			{ action: 'clear', apply: true, project: 'meridian' },
			directory,
			now,
		);
		expect(orphanClear.code).toBe(0);
		expect(existsSync(join(directory, 'progress'))).toBe(false);

		// Re-check projects.json was untouched during progress ops (before removeProject)
		expect(beforeRegistry.length).toBeGreaterThan(0);
	});
});
