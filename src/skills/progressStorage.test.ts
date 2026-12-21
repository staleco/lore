import {
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { initializeRegistry } from '../registry/storage.ts';
import {
	clearProjectProgress,
	inspectProjectProgress,
	readProjectProgress,
	recordProgressTopic,
	removeProgressTopic,
} from './progressStorage.ts';
import { MAX_PROGRESS_ENTRIES, ProgressError } from './progressTypes.ts';

const FIXED_TIME = () => '2026-12-19T12:00:00.000Z';

describe('progressStorage', () => {
	it('leaves zero directories or files on read, remove or clear when never opted in', () => {
		const { directory, file } = syntheticRegistry();
		const progressDir = join(directory, 'progress');

		expect(readProjectProgress(directory, 'atlas')).toBeUndefined();
		expect(removeProgressTopic(directory, 'atlas', 'queues')).toEqual({
			removed: false,
			remaining: 0,
		});
		expect(clearProjectProgress(directory, 'atlas')).toBe(false);
		expect(existsSync(directory)).toBe(false);

		initializeRegistry(directory);
		const before = readFileSync(file);
		expect(readProjectProgress(directory, 'atlas')).toBeUndefined();
		expect(existsSync(progressDir)).toBe(false);
		expect(readFileSync(file)).toEqual(before);
	});

	it('creates 0700/0600 per-project files on opt-in, updates case-insensitively and cleans up when empty', () => {
		const { directory, file } = syntheticRegistry();
		initializeRegistry(directory);
		const beforeRegistry = readFileSync(file);
		const progressDir = join(directory, 'progress');
		const atlasFile = join(progressDir, 'atlas.json');

		const first = recordProgressTopic(
			directory,
			'atlas',
			{ topic: 'Idempotency', status: 'in-progress', notes: 'Checked ADR 0004' },
			FIXED_TIME,
		);
		expect(first.action).toBe('created');
		expect(statSync(progressDir).mode & 0o7777).toBe(0o700);
		expect(statSync(atlasFile).mode & 0o7777).toBe(0o600);

		const second = recordProgressTopic(
			directory,
			'atlas',
			{ topic: 'queue retries', status: 'skipped' },
			FIXED_TIME,
		);
		expect(second.action).toBe('created');

		const updated = recordProgressTopic(
			directory,
			'atlas',
			{ topic: 'idempotency', status: 'completed', notes: 'Wrote dual-shop retry test' },
			() => '2026-12-19T13:00:00.000Z',
		);
		expect(updated.action).toBe('updated');
		expect(updated.progress.entries).toEqual([
			{
				topic: 'idempotency',
				status: 'completed',
				updatedAt: '2026-12-19T13:00:00.000Z',
				notes: 'Wrote dual-shop retry test',
			},
			{
				topic: 'queue retries',
				status: 'skipped',
				updatedAt: '2026-12-19T12:00:00.000Z',
			},
		]);

		expect(removeProgressTopic(directory, 'atlas', 'missing')).toEqual({
			removed: false,
			remaining: 2,
		});
		expect(removeProgressTopic(directory, 'atlas', 'IDEMPOTENCY')).toEqual({
			removed: true,
			remaining: 1,
		});
		expect(existsSync(atlasFile)).toBe(true);

		expect(removeProgressTopic(directory, 'atlas', 'queue retries')).toEqual({
			removed: true,
			remaining: 0,
		});
		expect(existsSync(atlasFile)).toBe(false);
		expect(existsSync(progressDir)).toBe(false);
		expect(readFileSync(file)).toEqual(beforeRegistry);
	});

	it('isolates concurrent projects and preserves other projects on clear', () => {
		const { directory } = syntheticRegistry();
		initializeRegistry(directory);
		const progressDir = join(directory, 'progress');

		recordProgressTopic(directory, 'atlas', { topic: 'queues', status: 'in-progress' }, FIXED_TIME);
		recordProgressTopic(
			directory,
			'meridian',
			{ topic: 'tables', status: 'completed' },
			FIXED_TIME,
		);

		expect(readProjectProgress(directory, 'atlas')?.entries.map((e) => e.topic)).toEqual([
			'queues',
		]);
		expect(readProjectProgress(directory, 'meridian')?.entries.map((e) => e.topic)).toEqual([
			'tables',
		]);

		expect(clearProjectProgress(directory, 'atlas')).toBe(true);
		expect(existsSync(join(progressDir, 'atlas.json'))).toBe(false);
		expect(existsSync(progressDir)).toBe(true);
		expect(readProjectProgress(directory, 'meridian')?.entries.map((e) => e.topic)).toEqual([
			'tables',
		]);

		expect(clearProjectProgress(directory, 'meridian')).toBe(true);
		expect(existsSync(progressDir)).toBe(false);
		expect(clearProjectProgress(directory, 'meridian')).toBe(false);
	});

	it('rejects symlinks, unsafe modes, hard links, locks, corrupt JSON, wrong projectId and limits', () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		const progressDir = join(directory, 'progress');

		// Symlinked progress directory
		const decoyDir = join(home, 'decoy');
		mkdirSync(decoyDir, { mode: 0o700 });
		symlinkSync(decoyDir, progressDir);
		expect(() => readProjectProgress(directory, 'atlas')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);

		// Replace with real private progress dir
		const { directory: dir2, home: home2 } = syntheticRegistry();
		initializeRegistry(dir2);
		const progressDir2 = join(dir2, 'progress');
		mkdirSync(progressDir2, { mode: 0o700 });

		// Symlinked file
		const outside = join(home2, 'outside.json');
		writeFileSync(outside, '{}', { mode: 0o600 });
		symlinkSync(outside, join(progressDir2, 'atlas.json'));
		expect(() => readProjectProgress(dir2, 'atlas')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);
		expect(() => clearProjectProgress(dir2, 'atlas')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);

		// Unsafe permissions (0644)
		const badMode = join(progressDir2, 'beta.json');
		writeFileSync(badMode, JSON.stringify({ schemaVersion: 1, projectId: 'beta', entries: [] }), {
			mode: 0o600,
		});
		chmodSync(badMode, 0o644);
		expect(() => readProjectProgress(dir2, 'beta')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);

		// Hard-linked file (nlink === 2)
		const linked = join(progressDir2, 'gamma.json');
		writeFileSync(linked, JSON.stringify({ schemaVersion: 1, projectId: 'gamma', entries: [] }), {
			mode: 0o600,
		});
		linkSync(linked, join(home2, 'gamma-hardlink.json'));
		expect(() => readProjectProgress(dir2, 'gamma')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);

		// Mismatched projectId & unsupported schemaVersion
		const mismatch = join(progressDir2, 'delta.json');
		writeFileSync(mismatch, JSON.stringify({ schemaVersion: 1, projectId: 'other', entries: [] }), {
			mode: 0o600,
		});
		expect(() => readProjectProgress(dir2, 'delta')).toThrowError(
			expect.objectContaining({ code: 'invalid' }),
		);

		const future = join(progressDir2, 'epsilon.json');
		writeFileSync(future, JSON.stringify({ schemaVersion: 2, projectId: 'epsilon', entries: [] }), {
			mode: 0o600,
		});
		expect(() => readProjectProgress(dir2, 'epsilon')).toThrowError(
			expect.objectContaining({ code: 'unsupported' }),
		);

		// Oversized file (rejected on read, still clearable when owned 0600)
		const big = join(progressDir2, 'zeta.json');
		writeFileSync(big, 'x'.repeat(65 * 1024), { mode: 0o600 });
		expect(() => readProjectProgress(dir2, 'zeta')).toThrowError(
			expect.objectContaining({ code: 'oversized' }),
		);
		expect(clearProjectProgress(dir2, 'zeta')).toBe(true);

		// Active per-project lock
		const lockPath = join(dir2, '.progress-locked.lock');
		writeFileSync(lockPath, '', { mode: 0o600 });
		expect(() =>
			recordProgressTopic(dir2, 'locked', { topic: 'queues', status: 'in-progress' }, FIXED_TIME),
		).toThrowError(expect.objectContaining({ code: 'locked' }));

		// Control character rejection
		expect(() =>
			recordProgressTopic(
				dir2,
				'atlas',
				{ topic: 'bad\u001b[31m', status: 'in-progress' },
				FIXED_TIME,
			),
		).toThrow(ProgressError);

		// Entry count cap
		const { directory: dir3 } = syntheticRegistry();
		initializeRegistry(dir3);
		for (let i = 0; i < MAX_PROGRESS_ENTRIES; i += 1) {
			recordProgressTopic(
				dir3,
				'capped',
				{ topic: `topic-${String(i).padStart(2, '0')}`, status: 'in-progress' },
				FIXED_TIME,
			);
		}
		expect(() =>
			recordProgressTopic(dir3, 'capped', { topic: 'overflow', status: 'in-progress' }, FIXED_TIME),
		).toThrowError(expect.objectContaining({ code: 'limit' }));
	});

	it('classifies persisted progress state and permits clearing owned unreadable files', () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		const progressDir = join(directory, 'progress');
		const file = join(progressDir, 'atlas.json');

		expect(inspectProjectProgress(directory, 'atlas')).toEqual({ state: 'absent' });
		recordProgressTopic(directory, 'atlas', { topic: 'queues', status: 'in-progress' }, FIXED_TIME);
		expect(inspectProjectProgress(directory, 'atlas')).toMatchObject({
			state: 'readable',
			progress: { schemaVersion: 1, projectId: 'atlas' },
		});

		const cases: [string, string][] = [
			['{not-json', 'invalid'],
			[JSON.stringify({ schemaVersion: 2, projectId: 'atlas', entries: [] }), 'unsupported'],
			['x'.repeat(65 * 1024), 'oversized'],
			[
				JSON.stringify({
					schemaVersion: 1,
					projectId: 'atlas',
					entries: Array.from({ length: MAX_PROGRESS_ENTRIES + 1 }, (_, index) => ({
						topic: `topic-${index}`,
						status: 'in-progress',
						updatedAt: FIXED_TIME(),
					})),
				}),
				'limit',
			],
		];
		for (const [content, code] of cases) {
			mkdirSync(progressDir, { recursive: true, mode: 0o700 });
			chmodSync(progressDir, 0o700);
			writeFileSync(file, content, { mode: 0o600 });
			chmodSync(file, 0o600);
			expect(inspectProjectProgress(directory, 'atlas')).toEqual({ state: 'unreadable', code });
			expect(clearProjectProgress(directory, 'atlas')).toBe(true);
			expect(existsSync(progressDir)).toBe(false);
		}

		mkdirSync(progressDir, { recursive: true, mode: 0o700 });
		chmodSync(progressDir, 0o700);
		const outside = join(home, 'outside.json');
		writeFileSync(outside, '{}', { mode: 0o600 });
		symlinkSync(outside, file);
		expect(() => inspectProjectProgress(directory, 'atlas')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);
		expect(() => clearProjectProgress(directory, 'atlas')).toThrowError(
			expect.objectContaining({ code: 'unsafe' }),
		);
		expect(existsSync(outside)).toBe(true);
	});
});
