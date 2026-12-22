import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
	freshOutput,
	localPath,
	MAX_ENTRIES,
	MAX_FILE_BYTES,
	MAX_FILES,
	MAX_SNAPSHOT_BYTES,
	payloadSegments,
	readBytes,
	writeNew,
} from './files.ts';
import {
	identity,
	isRecord,
	MANIFEST,
	MAX_METADATA_BYTES,
	parseMetadata,
	PAYLOAD,
	sha256,
	type Snapshot,
} from './manifest.ts';
import { verifySnapshot } from './verify.ts';

const BLOCK = 512;
const END = Buffer.alloc(2 * BLOCK);
const MAX_TAR = MAX_SNAPSHOT_BYTES + MAX_METADATA_BYTES + (MAX_FILES + 2) * BLOCK * 2;
export const MAX_ARCHIVE = MAX_TAR + 1024 * 1024;

// One reproducible POSIX ustar profile: regular files, zero timestamps, no extensions.
// During import compare the entire header to the expected bytes, never interpret tar paths.
function header(path: string, size: number): Buffer {
	const split = path.length > 100 ? path.lastIndexOf('/', 155) : -1;
	const name = path.slice(split + 1);
	if (name.length > 100) throw new Error('Path cannot be represented in ustar.');
	const block = Buffer.alloc(BLOCK);
	block.write(name);
	if (split > 0) block.write(path.slice(0, split), 345);
	block.write('0000644', 100);
	block.write('0000000', 108);
	block.write('0000000', 116);
	block.write(size.toString(8).padStart(11, '0'), 124);
	block.write('00000000000\0        0', 136);
	block.write('ustar', 257);
	block.write('00', 263);
	const checksum = block.reduce((sum, byte) => sum + byte, 0);
	block.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
	return block;
}

function padded(size: number): number {
	return Math.ceil(size / BLOCK) * BLOCK;
}

/** Produce a manifest-first gzip archive of the exact bytes verified on disk. */
export function packSnapshot(directory: string, digest: string): Buffer {
	const root = localPath(directory);
	const parts: Buffer[] = [];
	function append(path: string, bytes: Buffer) {
		parts.push(
			header(path, bytes.length),
			bytes,
			Buffer.alloc(padded(bytes.length) - bytes.length),
		);
	}
	const manifest = readBytes(join(root, MANIFEST), MAX_METADATA_BYTES);
	if (sha256(manifest) !== digest) throw new Error('Snapshot manifest changed.');
	append(MANIFEST, manifest);
	verifySnapshot(root, digest, (path, bytes) => append(`${PAYLOAD}/${path}`, bytes));
	parts.push(END);
	return gzipSync(Buffer.concat(parts), { maxOutputLength: MAX_ARCHIVE });
}

function readMember(tar: Buffer, offset: number, path: string, size: number): Buffer {
	const start = offset + BLOCK;
	const end = start + padded(size);
	if (
		end > tar.length ||
		!tar.subarray(offset, start).equals(header(path, size)) ||
		tar.subarray(start + size, end).some((byte) => byte !== 0)
	) {
		throw new Error('Invalid archive header, entry type, path or padding.');
	}
	return tar.subarray(start, start + size);
}

function readManifest(tar: Buffer, expected: Snapshot): Buffer {
	const field = tar.toString('latin1', 124, 135);
	const size = Number.parseInt(field, 8);
	if (!/^[0-7]{11}$/.test(field) || size > MAX_METADATA_BYTES) {
		throw new Error('Invalid archive manifest size.');
	}
	const bytes = readMember(tar, 0, MANIFEST, size);
	if (sha256(bytes) !== expected.sha256) throw new Error('Unexpected archive manifest digest.');
	const actual = identity(parseMetadata(bytes));
	for (const key of ['commit', 'version', 'base'] as const) {
		if (actual[key] !== expected[key]) throw new Error(`Unexpected archive ${key}.`);
	}
	return bytes;
}

function fileInfo(file: unknown) {
	if (!isRecord(file)) throw new Error('Invalid archive inventory.');
	const { path, bytes, sha256: digest } = file;
	if (
		typeof path !== 'string' ||
		typeof bytes !== 'number' ||
		!Number.isSafeInteger(bytes) ||
		bytes < 0 ||
		bytes > MAX_FILE_BYTES ||
		typeof digest !== 'string' ||
		!/^[0-9a-f]{64}$/.test(digest)
	) {
		throw new Error('Invalid archive file metadata.');
	}
	return { path, bytes, digest };
}

function payload(tar: Buffer, manifest: Buffer, budget: number): Map<string, Buffer> {
	const { files } = parseMetadata(manifest);
	if (!Array.isArray(files) || files.length > MAX_FILES) throw new Error('Invalid file count.');
	const contents = new Map<string, Buffer>();
	const directories = new Set<string>();
	let offset = BLOCK + padded(manifest.length);
	let remaining = Math.min(budget, MAX_SNAPSHOT_BYTES);
	for (const file of files) {
		const { path, bytes, digest } = fileInfo(file);
		const parts = payloadSegments(path);
		for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join('/'));
		remaining -= bytes;
		if (remaining < 0 || directories.size + files.length > MAX_ENTRIES || contents.has(path)) {
			throw new Error('Archive exceeds budget or contains duplicate paths.');
		}
		const data = readMember(tar, offset, `${PAYLOAD}/${path}`, bytes);
		if (sha256(data) !== digest) throw new Error('Archive content mismatch.');
		contents.set(path, data);
		offset += BLOCK + padded(bytes);
	}
	if (!tar.subarray(offset).equals(END)) throw new Error('Unexpected archive trailer.');
	return contents;
}

/** Check expansion, every header and every file before creating any output. */
export function unpackSnapshot(
	archive: Buffer,
	expected: Snapshot,
	output: string,
	budget = MAX_SNAPSHOT_BYTES,
): number {
	if (archive.length > MAX_ARCHIVE) throw new Error('Compressed archive too large.');
	const tar = gunzipSync(archive, { maxOutputLength: MAX_TAR });
	const manifest = readManifest(tar, expected);
	const files = payload(tar, manifest, budget);
	return freshOutput(output, [], (root) => {
		let size = 0;
		for (const [path, bytes] of files) {
			writeNew(root, `${PAYLOAD}/${path}`, bytes);
			size += bytes.length;
		}
		writeNew(root, MANIFEST, manifest);
		verifySnapshot(root, expected.sha256);
		return size;
	});
}
