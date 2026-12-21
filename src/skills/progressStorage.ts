import { randomUUID } from 'node:crypto';
import {
	closeSync,
	constants,
	fchmodSync,
	fstatSync,
	fsyncSync,
	linkSync,
	mkdirSync,
	openSync,
	readSync,
	realpathSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
	type BigIntStats,
} from 'node:fs';
import { join } from 'node:path';
import { sameVersion } from '../filesystem/confinement.ts';
import { hasCode, RegistryError } from '../registry/errors.ts';
import {
	checkLocation,
	inspect,
	openDirectory,
	owned,
	PRIVATE_FILE,
	sameFile,
	type Location,
} from '../registry/location.ts';
import { withExclusiveFile } from '../registry/lock.ts';
import { validId } from '../registry/validation.ts';
import {
	decodeProgress,
	encodeProgress,
	MAX_PROGRESS_BYTES,
	MAX_PROGRESS_ENTRIES,
	normalizeNotes,
	normalizeTopic,
	PROGRESS_SCHEMA_VERSION,
	ProgressError,
	type ProgressEntry,
	type ProgressErrorCode,
	type ProgressStatus,
	type ProjectProgress,
} from './progressTypes.ts';

const PRIVATE_DIR = 0o700;
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

export type UnreadableProgressCode = Extract<
	ProgressErrorCode,
	'invalid' | 'unsupported' | 'oversized' | 'limit'
>;

export type ProjectProgressState =
	| { readonly state: 'absent' }
	| { readonly state: 'readable'; readonly progress: ProjectProgress }
	| { readonly state: 'unreadable'; readonly code: UnreadableProgressCode };

export interface RecordTopicInput {
	readonly topic: string;
	readonly status: ProgressStatus;
	readonly notes?: string;
}

export interface RecordTopicResult {
	readonly action: 'created' | 'updated';
	readonly entry: ProgressEntry;
	readonly progress: ProjectProgress;
}

export interface RemoveTopicResult {
	readonly removed: boolean;
	readonly remaining: number;
}

function mapError(error: unknown): ProgressError {
	if (error instanceof ProgressError) return error;
	if (error instanceof RegistryError) {
		switch (error.problem) {
			case 'locked':
				return new ProgressError('locked');
			case 'conflict':
				return new ProgressError('conflict');
			case 'location':
				return new ProgressError('location');
			case 'unsafe':
				return new ProgressError('unsafe');
			default:
				return new ProgressError('invalid');
		}
	}
	if (hasCode(error, 'ELOOP') || hasCode(error, 'EACCES') || hasCode(error, 'EPERM')) {
		return new ProgressError('unsafe');
	}
	return new ProgressError('invalid');
}

function progressFilePath(progressDir: string, projectId: string): string {
	if (!validId(projectId)) throw new ProgressError('invalid');
	return join(progressDir, `${projectId}.json`);
}

function checkOwnedRegularFile(stats: BigIntStats): void {
	if (
		!stats.isFile() ||
		stats.nlink !== 1n ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_FILE)
	) {
		throw new ProgressError('unsafe');
	}
}

function checkProgressFile(stats: BigIntStats): void {
	checkOwnedRegularFile(stats);
	if (stats.size > BigInt(MAX_PROGRESS_BYTES)) throw new ProgressError('oversized');
}

function openProgressDirectory(
	location: Location,
	create: boolean,
): { readonly dir: string; readonly stats: BigIntStats } | undefined {
	const dir = join(location.directory, 'progress');
	let stats = inspect(dir);
	if (!stats) {
		if (!create) return undefined;
		try {
			mkdirSync(dir, { mode: PRIVATE_DIR });
		} catch (error) {
			if (!hasCode(error, 'EEXIST')) throw error;
		}
		stats = inspect(dir);
	}
	if (
		!stats?.isDirectory() ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_DIR) ||
		realpathSync.native(dir) !== dir ||
		inspect(join(dir, '.git'))
	) {
		throw new ProgressError('unsafe');
	}
	return { dir, stats };
}

function readSnapshot(
	location: Location,
	progressDir: { readonly dir: string; readonly stats: BigIntStats },
	file: string,
	stats: BigIntStats,
	projectId: string,
): ProjectProgress {
	checkProgressFile(stats);
	const fd = openSync(file, READ_FLAGS);
	try {
		if (!sameVersion(stats, fstatSync(fd, { bigint: true }))) {
			throw new ProgressError('conflict');
		}
		const bytes = Buffer.alloc(Number(stats.size));
		let offset = 0;
		while (offset < bytes.length) {
			const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
			if (!count) throw new ProgressError('conflict');
			offset += count;
		}
		checkLocation(location);
		if (!sameFile(progressDir.stats, inspect(progressDir.dir))) {
			throw new ProgressError('conflict');
		}
		const current = inspect(file);
		if (!current || !sameVersion(stats, current)) throw new ProgressError('conflict');
		return decodeProgress(bytes, projectId);
	} finally {
		closeSync(fd);
	}
}

function publishProgress(
	progressDir: { readonly dir: string; readonly stats: BigIntStats },
	file: string,
	projectId: string,
	payload: Buffer,
	previous: BigIntStats | undefined,
	checkWriter: () => void,
): void {
	checkWriter();
	const temp = join(progressDir.dir, `.progress-${projectId}-${randomUUID()}.tmp`);
	withExclusiveFile(temp, 'conflict', (fd, original) => {
		writeFileSync(fd, payload);
		fchmodSync(fd, PRIVATE_FILE);
		fsyncSync(fd);
		const staged = fstatSync(fd, { bigint: true });
		checkWriter();
		if (!sameFile(progressDir.stats, inspect(progressDir.dir))) {
			throw new ProgressError('conflict');
		}
		const current = inspect(temp);
		if (
			!sameFile(original, current) ||
			!current ||
			!sameVersion(staged, current) ||
			current.size !== BigInt(payload.length)
		) {
			throw new ProgressError('conflict');
		}
		if (!previous) {
			try {
				linkSync(temp, file);
			} catch (error) {
				if (hasCode(error, 'EEXIST')) throw new ProgressError('conflict');
				throw error;
			}
			return;
		}
		const target = inspect(file);
		if (!target || !sameVersion(previous, target)) throw new ProgressError('conflict');
		renameSync(temp, file);
	});
}

function withProgressLock<T>(
	location: Location,
	projectId: string,
	run: (check: () => void) => T,
): T {
	const lock = join(location.directory, `.progress-${projectId}.lock`);
	return withExclusiveFile(lock, 'locked', (_fd, original) => {
		function check() {
			checkLocation(location);
			const current = inspect(lock);
			if (!sameFile(original, current) || current?.nlink !== 1n) {
				throw new ProgressError('conflict');
			}
		}
		check();
		return run(check);
	});
}

function removeIfEmpty(dir: string): void {
	try {
		rmdirSync(dir);
	} catch (error) {
		if (!hasCode(error, 'ENOTEMPTY') && !hasCode(error, 'ENOENT')) throw error;
	}
}

/** Read saved learning progress for one project without creating any directories or files. */
export function readProjectProgress(
	directory: string,
	projectId: string,
): ProjectProgress | undefined {
	if (!validId(projectId)) throw new ProgressError('invalid');
	try {
		let location: Location;
		try {
			location = openDirectory(directory, false);
		} catch (error) {
			if (error instanceof RegistryError && error.problem === 'missing') return undefined;
			throw error;
		}
		const progressDir = openProgressDirectory(location, false);
		if (!progressDir) return undefined;
		const file = progressFilePath(progressDir.dir, projectId);
		const stats = inspect(file);
		if (!stats) return undefined;
		return readSnapshot(location, progressDir, file, stats, projectId);
	} catch (error) {
		throw mapError(error);
	}
}

function unreadableCode(code: ProgressErrorCode): UnreadableProgressCode | undefined {
	switch (code) {
		case 'invalid':
		case 'unsupported':
		case 'oversized':
		case 'limit':
			return code;
		default:
			return undefined;
	}
}

/** Classify saved progress for one project without creating storage or hiding unsafe states. */
export function inspectProjectProgress(directory: string, projectId: string): ProjectProgressState {
	if (!validId(projectId)) throw new ProgressError('invalid');
	try {
		const progress = readProjectProgress(directory, projectId);
		return progress ? { state: 'readable', progress } : { state: 'absent' };
	} catch (error) {
		if (error instanceof ProgressError) {
			const code = unreadableCode(error.code);
			if (code) return { state: 'unreadable', code };
		}
		throw error;
	}
}

/** Explicitly opt in and record or update one learning topic for a verified project. */
export function recordProgressTopic(
	directory: string,
	projectId: string,
	input: RecordTopicInput,
	now: () => string = () => new Date().toISOString(),
): RecordTopicResult {
	if (!validId(projectId)) throw new ProgressError('invalid');
	const topic = normalizeTopic(input.topic);
	const notes = input.notes !== undefined ? normalizeNotes(input.notes) : undefined;
	const entry: ProgressEntry = Object.freeze({
		topic,
		status: input.status,
		updatedAt: now(),
		...(notes !== undefined && { notes }),
	});
	try {
		const location = openDirectory(directory, false);
		return withProgressLock(location, projectId, (check) => {
			const progressDir = openProgressDirectory(location, true);
			if (!progressDir) throw new ProgressError('unsafe');
			const file = progressFilePath(progressDir.dir, projectId);
			const stats = inspect(file);
			const previous = stats
				? readSnapshot(location, progressDir, file, stats, projectId)
				: undefined;
			const existingEntries = previous ? [...previous.entries] : [];
			const key = topic.toLowerCase();
			const index = existingEntries.findIndex((item) => item.topic.toLowerCase() === key);
			const action: 'created' | 'updated' = index >= 0 ? 'updated' : 'created';
			if (index >= 0) {
				existingEntries[index] = entry;
			} else {
				if (existingEntries.length >= MAX_PROGRESS_ENTRIES) throw new ProgressError('limit');
				existingEntries.push(entry);
			}
			const next: ProjectProgress = {
				schemaVersion: PROGRESS_SCHEMA_VERSION,
				projectId,
				entries: existingEntries,
			};
			const payload = encodeProgress(next);
			publishProgress(progressDir, file, projectId, payload, stats, check);
			return { action, entry, progress: decodeProgress(payload, projectId) };
		});
	} catch (error) {
		throw mapError(error);
	}
}

/** Remove one saved learning topic; deletes the file and empty progress/ directory if last. */
export function removeProgressTopic(
	directory: string,
	projectId: string,
	topic: string,
): RemoveTopicResult {
	if (!validId(projectId)) throw new ProgressError('invalid');
	const cleanTopic = normalizeTopic(topic);
	try {
		let location: Location;
		try {
			location = openDirectory(directory, false);
		} catch (error) {
			if (error instanceof RegistryError && error.problem === 'missing') {
				return { removed: false, remaining: 0 };
			}
			throw error;
		}
		return withProgressLock(location, projectId, (check) => {
			const progressDir = openProgressDirectory(location, false);
			if (!progressDir) return { removed: false, remaining: 0 };
			const file = progressFilePath(progressDir.dir, projectId);
			const stats = inspect(file);
			if (!stats) return { removed: false, remaining: 0 };
			const previous = readSnapshot(location, progressDir, file, stats, projectId);
			const key = cleanTopic.toLowerCase();
			const remainingEntries = previous.entries.filter((item) => item.topic.toLowerCase() !== key);
			if (remainingEntries.length === previous.entries.length) {
				return { removed: false, remaining: previous.entries.length };
			}
			if (remainingEntries.length === 0) {
				check();
				const current = inspect(file);
				if (!current || !sameVersion(stats, current)) throw new ProgressError('conflict');
				unlinkSync(file);
				removeIfEmpty(progressDir.dir);
				return { removed: true, remaining: 0 };
			}
			const payload = encodeProgress({
				schemaVersion: PROGRESS_SCHEMA_VERSION,
				projectId,
				entries: remainingEntries,
			});
			publishProgress(progressDir, file, projectId, payload, stats, check);
			return { removed: true, remaining: remainingEntries.length };
		});
	} catch (error) {
		throw mapError(error);
	}
}

/** Delete all saved learning progress for one project and remove progress/ when empty. */
export function clearProjectProgress(directory: string, projectId: string): boolean {
	if (!validId(projectId)) throw new ProgressError('invalid');
	try {
		let location: Location;
		try {
			location = openDirectory(directory, false);
		} catch (error) {
			if (error instanceof RegistryError && error.problem === 'missing') return false;
			throw error;
		}
		return withProgressLock(location, projectId, (check) => {
			const progressDir = openProgressDirectory(location, false);
			if (!progressDir) return false;
			const file = progressFilePath(progressDir.dir, projectId);
			const stats = inspect(file);
			if (!stats) return false;
			checkOwnedRegularFile(stats);
			check();
			const current = inspect(file);
			if (!current || !sameVersion(stats, current)) throw new ProgressError('conflict');
			unlinkSync(file);
			removeIfEmpty(progressDir.dir);
			return true;
		});
	} catch (error) {
		throw mapError(error);
	}
}
