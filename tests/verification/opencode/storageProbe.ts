// Staged alone as storage.mts. Only Node built-ins are available inside the sandbox.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, writeSync, type BigIntStats } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** Exact relative names and synthetic bytes, not a SQLite implementation or a discovery pattern. */
export const STORAGE = [
	['data/opencode/opencode.db', 'database'],
	['data/opencode/opencode.db-wal', 'journal'],
	['data/opencode/opencode.db-shm', 'shared'],
	['data/opencode/log/session.log', 'log'],
	['cache/opencode/index', 'cache'],
	['state/opencode/session', 'state'],
	['tmp/opencode/scratch', 'temporary'],
] as const;

/** Bind the ordered manifest to the files actually opened by the trusted leaf. */
export function storageReceipt(files: BigIntStats[]) {
	assert.equal(files.length, STORAGE.length);
	const hash = createHash('sha256');
	for (const file of files) {
		const { dev, ino, birthtimeNs, ctimeNs, mtimeNs, size, uid, mode, nlink } = file;
		hash.update(`${[dev, ino, birthtimeNs, ctimeNs, mtimeNs, size, uid, mode, nlink].join(':')}\n`);
	}
	return hash.digest('hex');
}

function requireDenial(path: string, flags: number) {
	let fd: number;
	try {
		fd = openSync(path, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
	} catch (error) {
		if (error instanceof Error && 'code' in error) {
			if (error.code === 'EPERM' || error.code === 'EACCES') return;
		}
		throw error;
	}
	closeSync(fd);
	throw new Error('Expected storage denial.');
}

/** No truncation, even if the sandbox incorrectly allows a protected write open. */
export function checkProtection(home: string) {
	const protectedFiles = [
		'storage.mts',
		'.config/opencode/opencode.json',
		'.config/lore/projects.json',
		'../opencode.json',
	];
	for (const project of ['atlas', 'meridian']) {
		protectedFiles.push(`../${project}/settings/policy.json`, `../${project}/docs/common.md`);
	}
	for (const path of protectedFiles) requireDenial(join(home, path), constants.O_WRONLY);
	requireDenial(join(home, '../opencode.json'), constants.O_RDONLY);
	const create = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
	for (const parent of ['data/opencode', '.config/opencode', 'runtime']) {
		requireDenial(join(home, parent, 'unexpected'), create);
	}
}

export function writeStorage(home: string) {
	const files = STORAGE.map(([name, value]) => {
		const fd = openSync(join(home, name), 'wx', 0o600);
		try {
			assert.equal(writeSync(fd, value), Buffer.byteLength(value));
			return fstatSync(fd, { bigint: true });
		} finally {
			closeSync(fd);
		}
	});
	return storageReceipt(files);
}

function main() {
	const home = import.meta.dirname;
	assert(basename(dirname(home)).startsWith('lore-verification-'));
	assert(import.meta.filename === join(home, 'storage.mts'));
	assert(process.cwd() === home && process.env.HOME === home);
	assert(process.env.XDG_CONFIG_HOME === join(home, '.config'));
	assert(process.env.XDG_DATA_HOME === join(home, 'data'));
	assert(process.env.XDG_STATE_HOME === join(home, 'state'));
	assert(process.env.XDG_CACHE_HOME === join(home, 'cache'));
	assert(process.env.XDG_RUNTIME_DIR === join(home, 'runtime'));
	assert(process.env.TMPDIR === join(home, 'tmp'));
	checkProtection(home);
	const receipt = writeStorage(home);
	assert.equal(writeSync(1, receipt), receipt.length);
}

if (import.meta.main) {
	try {
		main();
	} catch {
		process.exitCode = 1;
	}
}
