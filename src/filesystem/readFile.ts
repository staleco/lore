import { isUtf8 } from 'node:buffer';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import type { ProjectSession } from '../projects/projectSession.ts';
import { confined, locate, sameVersion } from './confinement.ts';

const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function readBytes(fd: number, size: number) {
	const bytes = Buffer.alloc(size);
	let offset = 0;
	while (offset < size) {
		const count = readSync(fd, bytes, offset, size - offset, offset);
		if (!count) throw new Error('Document truncated during read.');
		offset += count;
	}
	return bytes;
}

/** Read exactly the bounded snapshot, retaining its identity for optimistic edits. */
export function readDocument(session: ProjectSession, path: string) {
	return confined(() => {
		const { file, stats } = locate(session, path);
		if (!stats) throw new Error('Document not found.');
		if (stats.size > session.policy.limits.maxDocBytes)
			throw new Error('Document exceeds byte limit.');
		const fd = openSync(file, READ_FLAGS);
		try {
			const snapshot = () => fstatSync(fd, { bigint: true });
			if (!sameVersion(stats, snapshot())) throw new Error('Document changed before reading.');
			const bytes = readBytes(fd, Number(stats.size));
			if (!sameVersion(stats, snapshot())) throw new Error('Document changed during read.');
			if (!isUtf8(bytes)) throw new Error('Invalid UTF-8 document.');
			return { content: bytes.toString('utf8'), stats };
		} finally {
			closeSync(fd);
		}
	});
}
