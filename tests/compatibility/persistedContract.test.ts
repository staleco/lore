import {
	chmodSync,
	existsSync,
	readFileSync,
	readdirSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

function mode(path: string) {
	return statSync(path).mode & 0o7777;
}

function createProject(home: string, id: string, project: ReturnType<typeof syntheticProject>) {
	return cliProcess(home, [
		'project',
		'add',
		id,
		'--config',
		project.policyPath,
		'--repo',
		project.base,
	]);
}

it('freezes exact persisted registry schema v1 shape, ordering and permissions', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	const meridian = syntheticProject('Meridian');
	const extra = syntheticProject('Meridian');

	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	const initial = { schemaVersion: 1, discovery: 'explicit', projects: [], repositories: [] };
	expect(readFileSync(file, 'utf8')).toBe(`${JSON.stringify(initial, null, 2)}\n`);
	expect(mode(directory)).toBe(0o700);
	expect(mode(file)).toBe(0o600);

	expect(
		(
			await cliProcess(home, [
				'project',
				'add',
				'meridian',
				'--config',
				meridian.policyPath,
				'--repo',
				meridian.base,
				'--read-write',
			])
		).code,
	).toBe(0);
	expect((await createProject(home, 'atlas', atlas)).code).toBe(0);
	expect((await cliProcess(home, ['link', 'meridian', '--repo', extra.base])).code).toBe(0);
	expect((await cliProcess(home, ['discovery', 'set', 'assisted'])).code).toBe(0);

	const expected = {
		schemaVersion: 1,
		discovery: 'assisted',
		projects: [
			{
				id: 'atlas',
				policyPath: atlas.policyPath,
				docsRoot: atlas.docsRoot,
				readOnly: true,
			},
			{
				id: 'meridian',
				policyPath: meridian.policyPath,
				docsRoot: meridian.docsRoot,
				readOnly: false,
			},
		],
		repositories: [
			{ path: atlas.base, projectId: 'atlas' },
			{ path: meridian.base, projectId: 'meridian' },
			{ path: extra.base, projectId: 'meridian' },
		].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
	};
	expect(readFileSync(file, 'utf8')).toBe(`${JSON.stringify(expected, null, 2)}\n`);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(mode(directory)).toBe(0o700);
	expect(mode(file)).toBe(0o600);
}, 30_000);

it('preserves legacy v1 registry omission and rejects unknown or future persisted schemas', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);

	const legacy = { schemaVersion: 1, projects: [], repositories: [] };
	writeFileSync(file, `${JSON.stringify(legacy, null, 2)}\n`, { mode: 0o600 });
	chmodSync(file, 0o600);
	expect((await createProject(home, 'atlas', atlas)).code).toBe(0);

	const upgraded = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
	expect(upgraded).toEqual({
		schemaVersion: 1,
		projects: [
			{
				id: 'atlas',
				policyPath: atlas.policyPath,
				docsRoot: atlas.docsRoot,
				readOnly: true,
			},
		],
		repositories: [{ path: atlas.base, projectId: 'atlas' }],
	});
	expect(Object.hasOwn(upgraded, 'discovery')).toBe(false);
	expect((await cliProcess(home, ['discovery'])).stdout).toBe('Discovery: explicit\n');

	const variants = [
		{ ...upgraded, unexpected: true },
		{
			...upgraded,
			projects: [{ ...(upgraded.projects as Record<string, unknown>[])[0], unexpected: true }],
		},
		{ ...upgraded, schemaVersion: 2 },
	];
	for (const variant of variants) {
		writeFileSync(file, `${JSON.stringify(variant, null, 2)}\n`, { mode: 0o600 });
		chmodSync(file, 0o600);
		const before = readFileSync(file, 'utf8');
		const read = await cliProcess(home, ['project', 'list']);
		expect(read.code).toBe(1);
		expect(read.stdout).toBe('');
		expect(read.stderr.trim()).not.toBe('');
		const write = await cliProcess(home, ['discovery', 'set', 'assisted']);
		expect(write.code).toBe(1);
		expect(write.stdout).toBe('');
		expect(write.stderr.trim()).not.toBe('');
		expect(readFileSync(file, 'utf8')).toBe(before);
		expect(readdirSync(directory)).toEqual(['projects.json']);
	}
}, 45_000);

it('freezes progress schema v1, zero-trace defaults and abandoned-lock recovery', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	expect((await createProject(home, 'atlas', atlas)).code).toBe(0);
	const registryBefore = readFileSync(file, 'utf8');

	const progressDir = join(directory, 'progress');
	const progressFile = join(progressDir, 'atlas.json');
	const lockFile = join(directory, '.progress-atlas.lock');

	const empty = await cliProcess(home, [
		'skill',
		'progress',
		'show',
		'--project',
		'atlas',
		'--json',
	]);
	expect(empty).toEqual({
		code: 0,
		stdout: '{\n  "projectId": "atlas",\n  "entries": []\n}\n',
		stderr: '',
	});
	expect(existsSync(progressDir)).toBe(false);

	const record = await cliProcess(home, [
		'skill',
		'progress',
		'record',
		'idempotency',
		'--project',
		'atlas',
		'--status',
		'in-progress',
		'--notes',
		'Checked ADR 0001',
	]);
	expect(record).toEqual({
		code: 0,
		stdout: 'Recorded learning progress for atlas: idempotency (in-progress).\n',
		stderr: '',
	});
	expect(
		(
			await cliProcess(home, [
				'skill',
				'progress',
				'record',
				'queues',
				'--project',
				'atlas',
				'--status',
				'completed',
			])
		).code,
	).toBe(0);

	const raw = readFileSync(progressFile, 'utf8');
	const persisted = JSON.parse(raw) as Record<string, unknown>;
	expect(Object.keys(persisted).sort()).toEqual(['entries', 'projectId', 'schemaVersion']);
	expect(persisted).toMatchObject({ schemaVersion: 1, projectId: 'atlas' });
	const entries = persisted.entries as Record<string, unknown>[];
	expect(entries.map((entry) => entry.topic)).toEqual(['idempotency', 'queues']);
	expect(Object.keys(entries[0] ?? {}).sort()).toEqual(['notes', 'status', 'topic', 'updatedAt']);
	expect(Object.keys(entries[1] ?? {}).sort()).toEqual(['status', 'topic', 'updatedAt']);
	expect(entries[0]).toMatchObject({
		topic: 'idempotency',
		status: 'in-progress',
		notes: 'Checked ADR 0001',
	});
	expect(entries[1]).toMatchObject({ topic: 'queues', status: 'completed' });
	for (const entry of entries) {
		const timestamp = entry.updatedAt as string;
		expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
		expect(Number.isNaN(Date.parse(timestamp))).toBe(false);
	}
	expect(raw).toBe(`${JSON.stringify(persisted, null, 2)}\n`);
	expect(mode(progressDir)).toBe(0o700);
	expect(mode(progressFile)).toBe(0o600);
	expect(readdirSync(progressDir)).toEqual(['atlas.json']);
	expect(readFileSync(file, 'utf8')).toBe(registryBefore);

	const shown = await cliProcess(home, [
		'skill',
		'progress',
		'show',
		'--project',
		'atlas',
		'--json',
	]);
	expect(JSON.parse(shown.stdout)).toEqual({ projectId: 'atlas', entries });

	writeFileSync(lockFile, '', { mode: 0o600 });
	chmodSync(lockFile, 0o600);
	const locked = await cliProcess(home, [
		'skill',
		'progress',
		'record',
		'review',
		'--project',
		'atlas',
	]);
	expect(locked.code).toBe(1);
	expect(locked.stdout).toBe('');
	expect(locked.stderr).toContain('locked');
	expect(readFileSync(progressFile, 'utf8')).toBe(raw);

	unlinkSync(lockFile);
	const recovered = await cliProcess(home, [
		'skill',
		'progress',
		'record',
		'review',
		'--project',
		'atlas',
	]);
	expect(recovered.code).toBe(0);
	expect(existsSync(lockFile)).toBe(false);

	for (const invalid of [
		'{not-json',
		JSON.stringify({ schemaVersion: 2, projectId: 'atlas', entries: [] }),
	]) {
		writeFileSync(progressFile, invalid, { mode: 0o600 });
		chmodSync(progressFile, 0o600);
		const before = readFileSync(progressFile, 'utf8');
		for (const argv of [
			['skill', 'progress', 'show', '--project', 'atlas'],
			['skill', 'progress', 'record', 'extra', '--project', 'atlas'],
		]) {
			const failed = await cliProcess(home, argv);
			expect(failed.code, argv.join(' ')).toBe(1);
			expect(failed.stdout).toBe('');
			expect(failed.stderr.trim()).not.toBe('');
			expect(readFileSync(progressFile, 'utf8')).toBe(before);
		}
	}
	expect(readFileSync(file, 'utf8')).toBe(registryBefore);
}, 45_000);
