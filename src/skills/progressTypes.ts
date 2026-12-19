import { parseConfiguration } from '../configuration/json.ts';
import { validId } from '../registry/validation.ts';

export const PROGRESS_SCHEMA_VERSION = 1;
export const MAX_PROGRESS_BYTES = 64 * 1024;
export const MAX_PROGRESS_ENTRIES = 64;
export const MAX_TOPIC_LENGTH = 80;
export const MAX_NOTES_LENGTH = 280;

export const PROGRESS_STATUSES = ['in-progress', 'completed', 'skipped'] as const;
export type ProgressStatus = (typeof PROGRESS_STATUSES)[number];

export interface ProgressEntry {
	readonly topic: string;
	readonly status: ProgressStatus;
	readonly updatedAt: string;
	readonly notes?: string;
}

export interface ProjectProgress {
	readonly schemaVersion: typeof PROGRESS_SCHEMA_VERSION;
	readonly projectId: string;
	readonly entries: readonly ProgressEntry[];
}

export type ProgressErrorCode =
	'invalid' | 'unsupported' | 'unsafe' | 'oversized' | 'locked' | 'conflict' | 'limit' | 'location';

const DEFAULT_MESSAGES: Record<ProgressErrorCode, string> = {
	invalid: 'Learning progress data is invalid.',
	unsupported: 'Learning progress schema version is not supported.',
	unsafe: 'Learning progress storage failed ownership, symlink or permission checks.',
	oversized: `Learning progress exceeds the ${MAX_PROGRESS_BYTES}-byte limit.`,
	locked: 'Learning progress is currently locked by another process.',
	conflict: 'Learning progress changed concurrently. Retry the command.',
	limit: `Learning progress supports at most ${MAX_PROGRESS_ENTRIES} topics per project.`,
	location: 'Learning progress storage location is invalid.',
};

export class ProgressError extends Error {
	readonly code: ProgressErrorCode;

	constructor(code: ProgressErrorCode, message = DEFAULT_MESSAGES[code]) {
		super(message);
		this.name = 'ProgressError';
		this.code = code;
	}
}

const UNSAFE_CHARS = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export function isProgressStatus(value: unknown): value is ProgressStatus {
	return typeof value === 'string' && (PROGRESS_STATUSES as readonly string[]).includes(value);
}

export function normalizeTopic(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_TOPIC_LENGTH || UNSAFE_CHARS.test(trimmed)) {
		throw new ProgressError(
			'invalid',
			`Topic must be 1–${MAX_TOPIC_LENGTH} printable characters without control characters.`,
		);
	}
	return trimmed;
}

export function normalizeNotes(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_NOTES_LENGTH || UNSAFE_CHARS.test(trimmed)) {
		throw new ProgressError(
			'invalid',
			`Notes must be 1–${MAX_NOTES_LENGTH} printable single-line characters.`,
		);
	}
	return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTimestamp(value: unknown): value is string {
	return typeof value === 'string' && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));
}

function compareTopics(a: ProgressEntry, b: ProgressEntry): number {
	const left = a.topic.toLowerCase();
	const right = b.topic.toLowerCase();
	return left < right ? -1 : left > right ? 1 : 0;
}

function validateEntry(value: unknown): ProgressEntry {
	if (!isRecord(value)) throw new ProgressError('invalid');
	const keys = Object.keys(value);
	const allowed = new Set(['topic', 'status', 'updatedAt', 'notes']);
	if (!keys.every((key) => allowed.has(key))) throw new ProgressError('invalid');
	const { topic, status, updatedAt, notes } = value;
	if (typeof topic !== 'string' || !isProgressStatus(status) || !validTimestamp(updatedAt)) {
		throw new ProgressError('invalid');
	}
	const cleanTopic = normalizeTopic(topic);
	if (cleanTopic !== topic) throw new ProgressError('invalid');
	if (notes !== undefined) {
		if (typeof notes !== 'string') throw new ProgressError('invalid');
		const cleanNotes = normalizeNotes(notes);
		if (cleanNotes !== notes) throw new ProgressError('invalid');
		return Object.freeze({ topic: cleanTopic, status, updatedAt, notes: cleanNotes });
	}
	return Object.freeze({ topic: cleanTopic, status, updatedAt });
}

/** Validate a decoded per-project progress payload strictly against its expected project ID. */
export function validateProgress(value: unknown, expectedProjectId: string): ProjectProgress {
	if (!validId(expectedProjectId)) throw new ProgressError('invalid');
	if (!isRecord(value)) throw new ProgressError('invalid');
	const keys = Object.keys(value);
	if (
		keys.length !== 3 ||
		!Object.hasOwn(value, 'schemaVersion') ||
		!Object.hasOwn(value, 'projectId') ||
		!Object.hasOwn(value, 'entries')
	) {
		throw new ProgressError('invalid');
	}
	if (!Number.isSafeInteger(value.schemaVersion)) throw new ProgressError('invalid');
	if (value.schemaVersion !== PROGRESS_SCHEMA_VERSION) throw new ProgressError('unsupported');
	if (value.projectId !== expectedProjectId || !Array.isArray(value.entries)) {
		throw new ProgressError('invalid');
	}
	if (value.entries.length > MAX_PROGRESS_ENTRIES) throw new ProgressError('limit');
	const parsed = value.entries.map(validateEntry);
	const seen = new Set<string>();
	for (const entry of parsed) {
		const key = entry.topic.toLowerCase();
		if (seen.has(key)) throw new ProgressError('invalid');
		seen.add(key);
	}
	return Object.freeze({
		schemaVersion: PROGRESS_SCHEMA_VERSION,
		projectId: expectedProjectId,
		entries: Object.freeze(parsed.sort(compareTopics)),
	});
}

export function decodeProgress(bytes: Buffer, expectedProjectId: string): ProjectProgress {
	if (bytes.length > MAX_PROGRESS_BYTES) throw new ProgressError('oversized');
	let parsed: unknown;
	try {
		parsed = parseConfiguration(bytes, MAX_PROGRESS_BYTES);
	} catch {
		throw new ProgressError('invalid');
	}
	return validateProgress(parsed, expectedProjectId);
}

export function encodeProgress(value: ProjectProgress): Buffer {
	const validated = validateProgress(value, value.projectId);
	const bytes = Buffer.from(`${JSON.stringify(validated, null, 2)}\n`);
	if (bytes.length > MAX_PROGRESS_BYTES) throw new ProgressError('oversized');
	return bytes;
}
