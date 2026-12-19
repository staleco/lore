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
const MAX_LEGACY_RECEIPT_BYTES = 512n;

/** Omit ephemeral st_dev (which shifts across macOS APFS reboots) while keeping persistent file identity. */
export function persistentIdentity(stats: BigIntStats) {
	return `${stats.ino}:${stats.birthtimeNs}`;
}

export function legacyIdentity(dev: string, stats: BigIntStats) {
	return `${dev}:${stats.ino}:${stats.birthtimeNs}`;
}

/** No paths from disk are used for restoration. Compare both possible receipts byte for byte. */
export function receiptBytes(file: BigIntStats, parent: BigIntStats, created: boolean) {
	return Buffer.from(
		`${JSON.stringify({
			version: 2,
			plugin: persistentIdentity(file),
			directory: persistentIdentity(parent),
			created,
		})}\n`,
	);
}

function legacyReceiptBytes(dev: string, file: BigIntStats, parent: BigIntStats, created: boolean) {
	return Buffer.from(
		`${JSON.stringify({
			version: 1,
			plugin: legacyIdentity(dev, file),
			directory: legacyIdentity(dev, parent),
			created,
		})}\n`,
	);
}

export function unchanged(path: string, original: BigIntStats) {
	const current = inspect(path);
	if (!current || !sameVersion(original, current)) conflict();
}

function readExact(path: string, stats: BigIntStats, expectedSize: number): Buffer {
	const fd = openSync(path, READ);
	try {
		if (!sameVersion(stats, fstatSync(fd, { bigint: true }))) conflict();
		const bytes = Buffer.alloc(expectedSize);
		let offset = 0;
		while (offset < bytes.length) {
			const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
			if (!count) conflict();
			offset += count;
		}
		unchanged(path, stats);
		return bytes;
	} finally {
		closeSync(fd);
	}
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
	return readExact(path, stats, expected.length).equals(expected);
}

/** Extract the single numeric st_dev prefix from a bounded legacy version-1 receipt for exact-byte checks. */
export function readLegacyReceiptDev(
	path: string,
	stats: BigIntStats,
	primaryField: string,
): string | undefined {
	if (
		!stats.isFile() ||
		stats.nlink !== 1n ||
		!owned(stats) ||
		(stats.mode & 0o7777n) !== BigInt(PRIVATE_FILE) ||
		stats.size === 0n ||
		stats.size > MAX_LEGACY_RECEIPT_BYTES
	)
		return undefined;
	try {
		const raw = readExact(path, stats, Number(stats.size)).toString('utf8');
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== 'object' || parsed === null || !('version' in parsed)) return undefined;
		if (parsed.version !== 1 || !(primaryField in parsed)) return undefined;
		const value = (parsed as Record<string, unknown>)[primaryField];
		if (typeof value !== 'string') return undefined;
		return /^(\d+):/.exec(value)?.[1];
	} catch {
		return undefined;
	}
}

function matchReceipt(
	path: string,
	receipt: BigIntStats,
	file: BigIntStats,
	parent: BigIntStats,
): boolean {
	if (matches(path, receipt, receiptBytes(file, parent, true))) return true;
	if (matches(path, receipt, receiptBytes(file, parent, false))) return false;
	const legacyDev =
		file.dev === parent.dev ? readLegacyReceiptDev(path, receipt, 'plugin') : undefined;
	if (legacyDev !== undefined) {
		if (matches(path, receipt, legacyReceiptBytes(legacyDev, file, parent, true))) return true;
		if (matches(path, receipt, legacyReceiptBytes(legacyDev, file, parent, false))) return false;
	}
	conflict();
}

export function inspectAdapter(layout: Layout) {
	const parent = checkDirectories(layout);
	const file = parent && inspect(layout.file);
	const receipt = inspect(layout.receipt);
	if (!file && !receipt) return { installed: false, parent } as const;
	if (!parent || !file || !receipt || !matches(layout.file, file, layout.bytes)) conflict();
	const created = matchReceipt(layout.receipt, receipt, file, parent);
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
