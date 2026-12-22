import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { packSnapshot, unpackSnapshot } from '../../scripts/docs/snapshots/archive.ts';
import { createSnapshot } from '../../scripts/docs/snapshots/create.ts';
import { MAX_FILE_BYTES } from '../../scripts/docs/snapshots/files.ts';
import { metadataBytes, sha256 } from '../../scripts/docs/snapshots/manifest.ts';
import { verifySnapshot } from '../../scripts/docs/snapshots/verify.ts';
import { buildSnapshot } from './docs-fixtures.ts';

const version = 'v1.0.1';
let root: string;
let output: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-tar-'));
	output = join(root, 'restored');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it('round-trips only the verified manifest and payload, including long and binary paths', () => {
	const { dist, snapshot } = buildSnapshot(root, { version });
	const file = `${'x'.repeat(94)}.png`;
	const bytes = Buffer.from([0, 255, 1]);
	writeFileSync(join(dist, 'docs', file), bytes);
	const directory = join(root, 'extended');
	const info = createSnapshot({ ...snapshot, dist, output: directory });
	const packed = packSnapshot(directory, info.sha256);
	expect(packSnapshot(directory, info.sha256)).toEqual(packed);
	expect(gunzipSync(packed).toString('ascii', 257, 265)).toBe('ustar\u000000');
	unpackSnapshot(packed, info, output);
	expect(verifySnapshot(output)).toEqual(info);
	expect(readFileSync(join(output, 'site/docs', file))).toEqual(bytes);
	expect(() => unpackSnapshot(packed, info, output)).toThrow();
	expect(verifySnapshot(output)).toEqual(info);
});

it('rejects a changed manifest, mismatched identity or exhausted aggregate budget before output', () => {
	const { snapshot, directory } = buildSnapshot(root, { version });
	const packed = packSnapshot(directory, snapshot.sha256);
	for (const change of [
		{ version: 'v1.1.0' },
		{ commit: 'c'.repeat(40) },
		{ sha256: 'f'.repeat(64) },
		{ base: '/' },
	]) {
		expect(() => unpackSnapshot(packed, { ...snapshot, ...change }, output)).toThrow();
	}
	expect(() => unpackSnapshot(packed, snapshot, output, 1)).toThrow('budget');
	expect(existsSync(output)).toBe(false);
});

it('rejects links, extensions, traversal headers, damaged bytes and extra entries', () => {
	const { snapshot, directory } = buildSnapshot(root, { version });
	const tar = gunzipSync(packSnapshot(directory, snapshot.sha256));
	const first = tar.indexOf('site/cli/index.html');
	expect(first).toBeGreaterThan(512);
	for (const [offset, value] of [
		[first, '../outside'],
		[first + 156, '1'],
		[first + 156, '2'],
		[first + 156, 'x'],
		[first + 512, 'changed'],
		[tar.length - 1024, 'extra'],
	] as const) {
		const corrupted = Buffer.from(tar);
		corrupted.write(value, offset);
		expect(() => unpackSnapshot(gzipSync(corrupted), snapshot, output)).toThrow();
		expect(existsSync(output)).toBe(false);
	}
});

it('checks even a pinned inventory for unsafe paths and oversized files', () => {
	const { snapshot, directory } = buildSnapshot(root, { version });
	const tar = gunzipSync(packSnapshot(directory, snapshot.sha256));
	const size = Number.parseInt(tar.toString('ascii', 124, 135), 8);
	const original = tar.toString('utf8', 512, 512 + size);
	const changed = original.replace('cli/index.html', '../xindex.html');
	const bytes = Buffer.from(changed);
	expect(bytes.length).toBe(size);
	bytes.copy(tar, 512);
	const pin = { ...snapshot, sha256: sha256(bytes) };
	expect(() => unpackSnapshot(gzipSync(tar), pin, output)).toThrow('Unsafe');
	expect(existsSync(output)).toBe(false);
	const file = { path: 'site.js', bytes: MAX_FILE_BYTES + 1, sha256: 'a'.repeat(64) };
	const manifest = metadataBytes({ ...snapshot, schema: 1, files: [file] });
	const padded = Buffer.from(manifest.toString().padEnd(size, ' '));
	padded.copy(tar, 512);
	const proof = { ...snapshot, sha256: sha256(padded) };
	expect(() => unpackSnapshot(gzipSync(tar), proof, output)).toThrow('metadata');
});
