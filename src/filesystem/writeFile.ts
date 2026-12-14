import { randomUUID } from 'node:crypto';
import {
	closeSync,
	fchmodSync,
	fstatSync,
	linkSync,
	lstatSync,
	openSync,
	renameSync,
	unlinkSync,
	writeFileSync,
	type BigIntStats,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { ProjectSession } from '../projects/projectSession.ts';
import { confined, locate, requireWritable, sameVersion } from './confinement.ts';

type Consent = { overwrite?: boolean } | { expected: BigIntStats };
const PRIVATE_FILE = 0o600;
const PERMISSIONS = 0o777n;

function checkConsent(current: BigIntStats | undefined, consent: Consent) {
	if ('expected' in consent) {
		if (!current || !sameVersion(consent.expected, current)) throw new Error('Edit conflict.');
	} else if (current && consent.overwrite !== true) {
		throw new Error('Document already exists. Explicit overwrite required.');
	}
}

function isOwned(path: string, snapshot: BigIntStats) {
	const current = lstatSync(path, { bigint: true, throwIfNoEntry: false });
	return current?.dev === snapshot.dev && current.ino === snapshot.ino;
}

function stage(file: string, content: string, mode: number, publish: (temp: string) => void) {
	const temp = join(dirname(file), `.lore-${randomUUID()}`);
	const fd = openSync(temp, 'wx', PRIVATE_FILE);
	let owned: BigIntStats | undefined;
	try {
		owned = fstatSync(fd, { bigint: true });
		writeFileSync(fd, content, 'utf8');
		fchmodSync(fd, mode);
		if (!isOwned(temp, owned)) throw new Error('Staged document changed.');
		publish(temp);
	} finally {
		try {
			closeSync(fd);
		} finally {
			if (owned && isOwned(temp, owned)) unlinkSync(temp);
		}
	}
}

function publishStaged(
	session: ProjectSession,
	path: string,
	temp: string,
	previous?: BigIntStats,
) {
	const { file, stats } = locate(session, path);
	if (!previous) {
		// link, unlike rename, cannot replace a destination created after our last check.
		linkSync(temp, file);
		return;
	}
	if (!stats || !sameVersion(previous, stats)) throw new Error('Overwrite conflict.');
	renameSync(temp, file);
}

/** Publish a complete file without replacing a competing creator or a known stale snapshot. */
export function writeDocument(
	session: ProjectSession,
	path: string,
	content: string,
	consent: Consent,
) {
	requireWritable(session);
	if (typeof content !== 'string' || !content.isWellFormed())
		throw new Error('Expected valid document text.');
	const bytesWritten = Buffer.byteLength(content, 'utf8');
	if (bytesWritten > session.policy.limits.maxDocBytes)
		throw new Error('Document exceeds byte limit.');
	return confined(() => {
		const { file, stats } = locate(session, path, !('expected' in consent));
		checkConsent(stats, consent);
		const mode = stats ? Number(stats.mode & PERMISSIONS) : PRIVATE_FILE;
		stage(file, content, mode, (temp) => publishStaged(session, path, temp, stats));
		return { path, created: !stats, bytesWritten };
	});
}
