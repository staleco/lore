import { createHash } from 'node:crypto';
import {
	existsSync,
	linkSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	truncateSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createSnapshot } from '../../scripts/docs/snapshots/create.ts';
import { MAX_FILE_BYTES } from '../../scripts/docs/snapshots/files.ts';
import { verifySnapshot } from '../../scripts/docs/snapshots/verify.ts';

const release = { version: 'v0.2.1', commit: 'a'.repeat(40), base: '/lore' };
const page = '<h1>Guide</h1><script src="/lore/v0.2.1/site.js" defer></script>';
let root: string;
let dist: string;
let output: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-snapshots-'));
	dist = join(root, 'dist');
	output = join(root, 'snapshot');
	for (const route of ['', 'docs', 'cli', 'getting-started', 'clients', 'mcp']) {
		mkdirSync(join(dist, route), { recursive: true });
		writeFileSync(join(dist, route, 'index.html'), page);
	}
	writeFileSync(join(dist, 'site.js'), 'void 0;');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function capture() {
	return createSnapshot({ ...release, dist, output });
}

it('retains exact binary bytes and a deterministic, independently checkable manifest', () => {
	const image = Buffer.from([0, 255, 36, 128]);
	writeFileSync(join(dist, 'logo.png'), image);
	const saved = capture();
	const second = createSnapshot({ ...release, dist, output: join(root, 'another') });
	expect(second).toEqual(saved);
	rmSync(dist, { recursive: true });
	const manifest = readFileSync(join(output, 'snapshot.json'));
	expect(saved.sha256).toBe(createHash('sha256').update(manifest).digest('hex'));
	expect(JSON.parse(manifest.toString())).toMatchObject({
		...release,
		files: expect.arrayContaining([
			{ path: 'logo.png', bytes: 4, sha256: createHash('sha256').update(image).digest('hex') },
		]),
	});
	expect(verifySnapshot(output, saved.sha256)).toEqual(saved);
	expect(readFileSync(join(output, 'site/logo.png'))).toEqual(image);
	expect(() => verifySnapshot(output, 'b'.repeat(64))).toThrow('digest');
});

it('rejects omitted, modified and unlisted files even without an external digest', () => {
	capture();
	const path = join(output, 'site/site.js');
	rmSync(path);
	expect(() => verifySnapshot(output)).toThrow('Missing required');
	writeFileSync(path, 'void 1;');
	expect(() => verifySnapshot(output)).toThrow('inventory mismatch');
	writeFileSync(path, 'void 0;');
	writeFileSync(join(output, 'site/extra.js'), 'unexpected');
	expect(() => verifySnapshot(output)).toThrow('inventory mismatch');
});

it('does not follow paths from an altered manifest', () => {
	capture();
	const file = join(output, 'snapshot.json');
	const raw = readFileSync(file, 'utf8');
	writeFileSync(file, raw.replace('"site.js"', '"../../outside.js"'));
	expect(() => verifySnapshot(output)).toThrow('inventory mismatch');
	expect(existsSync(join(root, 'outside.js'))).toBe(false);
});

it('rejects a mismatched build mount, invalid commit or unsafe base before retaining output', () => {
	for (const change of [
		{ version: 'v0.3.0' },
		{ version: '../next' },
		{ base: '/lore/../other' },
		{ commit: 'deadbeef' },
	]) {
		expect(() => createSnapshot({ ...release, ...change, dist, output })).toThrow();
		expect(existsSync(output)).toBe(false);
	}
});

it('rejects linked files, redirected roots, hidden entries and unsupported payloads', () => {
	const outside = join(root, 'outside.js');
	writeFileSync(outside, 'private');
	const alias = join(root, 'alias');
	symlinkSync(dist, alias);
	expect(() => createSnapshot({ ...release, dist: alias, output })).toThrow('symlinks');
	expect(() => createSnapshot({ ...release, dist, output: join(alias, 'out') })).toThrow();
	const file = join(dist, 'linked.js');
	symlinkSync(outside, file);
	expect(capture).toThrow('Unsupported');
	rmSync(file);
	linkSync(outside, file);
	expect(capture).toThrow('without links');
	rmSync(file);
	writeFileSync(join(dist, '.hidden'), 'private');
	expect(capture).toThrow('Unsafe');
	expect(existsSync(output)).toBe(false);
	expect(readFileSync(outside, 'utf8')).toBe('private');
});

it('stops on an oversized file and permits a clean retry', () => {
	truncateSync(join(dist, 'site.js'), MAX_FILE_BYTES + 1);
	expect(capture).toThrow('byte limit');
	expect(existsSync(output)).toBe(false);
	writeFileSync(join(dist, 'site.js'), 'void 0;');
	expect(capture()).toMatchObject(release);
});

it('leaves existing output and the input tree intact, including equal-prefix siblings', () => {
	const sibling = join(root, 'dist-backup');
	const saved = createSnapshot({ ...release, dist, output: sibling });
	expect(() => createSnapshot({ ...release, dist, output: sibling })).toThrow();
	expect(() => createSnapshot({ ...release, dist, output: join(dist, 'out') })).toThrow('outside');
	expect(verifySnapshot(sibling)).toEqual(saved);
	expect(readFileSync(join(dist, 'index.html'), 'utf8')).toBe(page);
	expect(existsSync(join(dist, 'out'))).toBe(false);
});
