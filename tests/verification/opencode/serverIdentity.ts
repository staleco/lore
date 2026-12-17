import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { parseConfiguration } from '../../../src/configuration/json.ts';
import { sameVersion } from '../../../src/filesystem/confinement.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { inspect, owned } from '../../../src/registry/location.ts';
import { storedPath } from '../../../src/registry/paths.ts';

const BUILD = {
	version: '2.5.1',
	bytes: 240_914_528,
	digest: '2597d42cb7b5397ffa2616a1ddc169574b187d5bdc4aa8319d8f257ff3afb4d8',
};

/** Read at most one candidate, through a single descriptor. No version subprocess or PATH search. */
export function fingerprint(path: string) {
	assert(storedPath(path) && realpathSync.native(path) === path);
	const original = inspect(path);
	assert(original);
	assert(original.isFile() && original.nlink === 1n && owned(original));
	assert((original.mode & 0o6122n) === 0o100n && original.size <= BigInt(BUILD.bytes));
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		assert(sameVersion(original, fstatSync(fd, { bigint: true })));
		const hash = createHash('sha256');
		const block = Buffer.alloc(64 * 1024);
		const bytes = Number(original.size);
		for (let offset = 0; offset < bytes; ) {
			const count = readSync(fd, block, 0, Math.min(block.length, bytes - offset), offset);
			assert(count > 0);
			hash.update(block.subarray(0, count));
			offset += count;
		}
		const current = inspect(path);
		assert(current && sameVersion(original, current) && realpathSync.native(path) === path);
		return { bytes, digest: hash.digest('hex') };
	} finally {
		closeSync(fd);
	}
}

/** A matching /api/info response can corroborate an owned process, never authorize a connection. */
export function matchesCandidate(
	image: ReturnType<typeof fingerprint>,
	pid: number,
	info: unknown,
) {
	return (
		image.bytes === BUILD.bytes &&
		image.digest === BUILD.digest &&
		Number.isSafeInteger(pid) &&
		pid > 1 &&
		isRecord(info) &&
		info.pid === pid &&
		info.version === BUILD.version
	);
}

/** Compare the complete readiness URL. Never derive a connection target from untrusted text. */
export function checkEndpoint(reply: Buffer, port: number) {
	assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
	const value = parseConfiguration(reply, 128);
	assert(isRecord(value) && Object.keys(value).length === 1);
	assert(value.url === `http://127.0.0.1:${port}`);
}
