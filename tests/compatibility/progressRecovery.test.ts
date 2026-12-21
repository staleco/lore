import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

async function setup() {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	const meridian = syntheticProject('Meridian');
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	for (const [id, project] of [
		['atlas', atlas],
		['meridian', meridian],
	] as const) {
		const added = await cliProcess(home, [
			'project',
			'add',
			id,
			'--config',
			project.policyPath,
			'--repo',
			project.base,
		]);
		expect(added.code, id).toBe(0);
	}
	return { home, directory, file };
}

function writeProgress(directory: string, id: string, content: string) {
	const progressDir = join(directory, 'progress');
	mkdirSync(progressDir, { recursive: true, mode: 0o700 });
	chmodSync(progressDir, 0o700);
	const file = join(progressDir, `${id}.json`);
	writeFileSync(file, content, { mode: 0o600 });
	chmodSync(file, 0o600);
	return { progressDir, file };
}

function validProgress(id: string, topic: string) {
	return JSON.stringify({
		schemaVersion: 1,
		projectId: id,
		entries: [{ topic, status: 'in-progress', updatedAt: '2026-12-19T12:00:00.000Z' }],
	});
}

it('recovers unreadable owned progress via preview and explicit apply', async () => {
	const { home, directory, file } = await setup();
	expect(
		(
			await cliProcess(home, [
				'skill',
				'progress',
				'record',
				'tables',
				'--project',
				'meridian',
				'--status',
				'completed',
			])
		).code,
	).toBe(0);
	const meridianFile = join(directory, 'progress', 'meridian.json');
	const meridianBefore = readFileSync(meridianFile, 'utf8');
	const registryBefore = readFileSync(file, 'utf8');

	const unreadable = [
		'{not-json',
		JSON.stringify({ schemaVersion: 2, projectId: 'atlas', entries: [] }),
		'x'.repeat(65 * 1024),
		JSON.stringify({
			schemaVersion: 1,
			projectId: 'atlas',
			entries: Array.from({ length: 65 }, (_, index) => ({
				topic: `topic-${index}`,
				status: 'in-progress',
				updatedAt: '2026-12-19T12:00:00.000Z',
			})),
		}),
	];
	for (const content of unreadable) {
		const { file: progressFile } = writeProgress(directory, 'atlas', content);
		const before = readFileSync(progressFile, 'utf8');
		for (const argv of [
			['skill', 'progress', 'show', '--project', 'atlas'],
			['skill', 'progress', 'record', 'review', '--project', 'atlas'],
			['skill', 'progress', 'remove', 'review', '--project', 'atlas'],
		]) {
			const failed = await cliProcess(home, argv);
			expect(failed.code, argv.join(' ')).toBe(1);
			expect(failed.stdout).toBe('');
			expect(failed.stderr.trim()).not.toBe('');
			expect(readFileSync(progressFile, 'utf8')).toBe(before);
		}

		const preview = await cliProcess(home, ['skill', 'progress', 'clear', '--project', 'atlas']);
		expect(preview.code).toBe(0);
		expect(preview.stderr).toBe('');
		expect(preview.stdout).toContain(
			'Preview: remove unreadable saved learning progress for atlas',
		);
		expect(readFileSync(progressFile, 'utf8')).toBe(before);

		const cleared = await cliProcess(home, [
			'skill',
			'progress',
			'clear',
			'--project',
			'atlas',
			'--apply',
		]);
		expect(cleared).toEqual({
			code: 0,
			stdout: 'Cleared saved learning progress for atlas.\n',
			stderr: '',
		});
		expect(existsSync(progressFile)).toBe(false);
		expect(readFileSync(meridianFile, 'utf8')).toBe(meridianBefore);
		expect(readFileSync(file, 'utf8')).toBe(registryBefore);
	}
	expect(existsSync(join(directory, 'progress'))).toBe(true);
}, 60_000);

it('clears an orphaned unreadable progress file by project ID without touching others', async () => {
	const { home, directory, file } = await setup();
	for (const [id, topic] of [
		['atlas', 'queues'],
		['meridian', 'tables'],
	] as const) {
		expect(
			(await cliProcess(home, ['skill', 'progress', 'record', topic, '--project', id])).code,
		).toBe(0);
	}
	expect((await cliProcess(home, ['project', 'remove', 'atlas', '--unlink'])).code).toBe(0);
	const { file: atlasFile } = writeProgress(directory, 'atlas', '{not-json');
	const meridianFile = join(directory, 'progress', 'meridian.json');
	const meridianBefore = readFileSync(meridianFile, 'utf8');
	const registryBefore = readFileSync(file, 'utf8');

	const preview = await cliProcess(home, ['skill', 'progress', 'clear', '--project', 'atlas']);
	expect(preview.code).toBe(0);
	expect(preview.stdout).toContain('Preview: remove unreadable saved learning progress for atlas');
	expect(existsSync(atlasFile)).toBe(true);

	const cleared = await cliProcess(home, [
		'skill',
		'progress',
		'clear',
		'--project',
		'atlas',
		'--apply',
	]);
	expect(cleared.code).toBe(0);
	expect(existsSync(atlasFile)).toBe(false);
	expect(readFileSync(meridianFile, 'utf8')).toBe(meridianBefore);
	expect(readFileSync(file, 'utf8')).toBe(registryBefore);
}, 45_000);

it('keeps active locks, unsafe modes and symlinks fail-closed for progress clear', async () => {
	const { home, directory } = await setup();
	expect(
		(await cliProcess(home, ['skill', 'progress', 'record', 'review', '--project', 'atlas'])).code,
	).toBe(0);
	const progressDir = join(directory, 'progress');
	const progressFile = join(progressDir, 'atlas.json');
	const lockFile = join(directory, '.progress-atlas.lock');
	writeFileSync(lockFile, '', { mode: 0o600 });
	chmodSync(lockFile, 0o600);
	const locked = await cliProcess(home, [
		'skill',
		'progress',
		'clear',
		'--project',
		'atlas',
		'--apply',
	]);
	expect(locked.code).toBe(1);
	expect(locked.stdout).toBe('');
	expect(locked.stderr).toContain('locked');
	expect(existsSync(progressFile)).toBe(true);
	unlinkSync(lockFile);

	chmodSync(progressFile, 0o644);
	const unsafe = await cliProcess(home, [
		'skill',
		'progress',
		'clear',
		'--project',
		'atlas',
		'--apply',
	]);
	expect(unsafe.code).toBe(1);
	expect(unsafe.stdout).toBe('');
	expect(unsafe.stderr.trim()).not.toBe('');
	expect(existsSync(progressFile)).toBe(true);
	chmodSync(progressFile, 0o600);

	unlinkSync(progressFile);
	const outside = join(home, 'outside.json');
	writeFileSync(outside, '{}', { mode: 0o600 });
	symlinkSync(outside, progressFile);
	const linked = await cliProcess(home, [
		'skill',
		'progress',
		'clear',
		'--project',
		'atlas',
		'--apply',
	]);
	expect(linked.code).toBe(1);
	expect(linked.stdout).toBe('');
	expect(linked.stderr.trim()).not.toBe('');
	expect(existsSync(outside)).toBe(true);

	unlinkSync(progressFile);
	writeFileSync(progressFile, validProgress('atlas', 'review'), { mode: 0o600 });
	chmodSync(progressFile, 0o600);
	const recovered = await cliProcess(home, [
		'skill',
		'progress',
		'clear',
		'--project',
		'atlas',
		'--apply',
	]);
	expect(recovered.code).toBe(0);
	expect(existsSync(progressFile)).toBe(false);
	expect(existsSync(progressDir)).toBe(false);
}, 45_000);
