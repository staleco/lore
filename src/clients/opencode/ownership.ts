import { closeSync, constants, fstatSync, openSync, readSync, type BigIntStats } from 'node:fs';
import { sameVersion } from '../../filesystem/confinement.ts';
import { inspect, owned, PRIVATE_FILE, registryDirectory } from '../../registry/location.ts';
import {
	adapterLayout,
	checkDirectories,
	checkSeparation,
	conflict,
	type Layout,
} from './layout.ts';

const READ = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function identity(stats: BigIntStats) {
	return `${stats.dev}:${stats.ino}:${stats.birthtimeNs}`;
}

/** No paths from disk are used for restoration. Compare both possible receipts byte for byte. */
export function receiptBytes(file: BigIntStats, parent: BigIntStats, created: boolean) {
	return Buffer.from(
		JSON.stringify({ version: 1, plugin: identity(file), directory: identity(parent), created }) +
			'\n',
	);
}

export function unchanged(path: string, original: BigIntStats) {
	const current = inspect(path);
	if (!current || !sameVersion(original, current)) conflict();
}

/** Restrict reads to the expected artifact size, rejecting replaced or shared files. */
export function matches(path: string, stats: BigIntStats, expected: Buffer) {
	if (
		!stats.isFile() ||
		stats.nlink !== 1n ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_FILE) ||
		stats.size !== BigInt(expected.length)
	)
		return false;
	const fd = openSync(path, READ);
	try {
		if (!sameVersion(stats, fstatSync(fd, { bigint: true }))) conflict();
		const bytes = Buffer.alloc(expected.length);
		let offset = 0;
		while (offset < bytes.length) {
			const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
			if (!count) conflict();
			offset += count;
		}
		unchanged(path, stats);
		return bytes.equals(expected);
	} finally {
		closeSync(fd);
	}
}

export function inspectAdapter(layout: Layout) {
	const parent = checkDirectories(layout);
	const file = parent && inspect(layout.file);
	const receipt = inspect(layout.receipt);
	if (!file && !receipt) return { installed: false, parent } as const;
	if (!parent || !file || !receipt || !matches(layout.file, file, layout.bytes)) conflict();
	const created = matches(layout.receipt, receipt, receiptBytes(file, parent, true));
	if (!created && !matches(layout.receipt, receipt, receiptBytes(file, parent, false))) conflict();
	return { installed: true, parent, file, receipt, created } as const;
}

export type Installed = Extract<ReturnType<typeof inspectAdapter>, { installed: true }>;

/** Report disk evidence only. A plugin file does not establish activation or connection. */
export function adapterEvidence() {
	let layout: Layout;
	try {
		layout = adapterLayout(registryDirectory());
		checkSeparation(layout);
	} catch {
		return { state: 'unknown', restore: 'unknown' } as const;
	}
	try {
		if (!inspectAdapter(layout).installed)
			return { state: 'absent', restore: 'unnecessary' } as const;
		return { state: 'installed', restore: 'eligible' } as const;
	} catch {
		return { state: 'conflict', restore: 'blocked' } as const;
	}
}
