import { createHash } from 'node:crypto';
import { chmodSync, linkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { PrivateTree } from './environment.ts';
import { checkEndpoint, fingerprint, matchesCandidate } from './serverIdentity.ts';

it('hashes a synthetic executable without running it and rejects aliases or unsafe modes', () => {
	const tree = new PrivateTree();
	onTestFinished(() => rmSync(tree.root, { recursive: true, force: true }));
	const file = join(tree.root, 'image');
	const bytes = Buffer.alloc(65_537, 0xaa);
	writeFileSync(file, bytes, { mode: 0o700 });
	const image = fingerprint(file);
	expect(image).toEqual({
		bytes: bytes.length,
		digest: createHash('sha256').update(bytes).digest('hex'),
	});
	expect(matchesCandidate(image, 123, { pid: 123, version: '2.5.1' })).toBe(false);
	const alias = join(tree.root, 'alias');
	symlinkSync(file, alias);
	expect(() => fingerprint(alias)).toThrow();
	chmodSync(file, 0o720);
	expect(() => fingerprint(file)).toThrow();
	chmodSync(file, 0o700);
	linkSync(file, join(tree.root, 'other'));
	expect(() => fingerprint(file)).toThrow();
});

it('requires the reviewed executable, server PID and version together', () => {
	const image = {
		bytes: 240_914_528,
		digest: '2597d42cb7b5397ffa2616a1ddc169574b187d5bdc4aa8319d8f257ff3afb4d8',
	};
	const info = { pid: 123, version: '2.5.1' };
	expect(matchesCandidate(image, 123, info)).toBe(true);
	expect(matchesCandidate({ ...image, digest: 'changed' }, 123, info)).toBe(false);
	expect(matchesCandidate(image, 124, info)).toBe(false);
	expect(matchesCandidate(image, 123, { ...info, version: '2.5.2' })).toBe(false);
});

it('accepts only the preselected endpoint and rejects duplicate or extra readiness fields', () => {
	const url = 'http://127.0.0.1:51022';
	const check = (value: string) => checkEndpoint(Buffer.from(value), 51022);
	check(JSON.stringify({ url }));
	for (const other of [
		'http://127.0.0.1:51023',
		'http://localhost:51022',
		'http://127.1:51022',
		'http://user@127.0.0.1:51022',
		`${url}/`,
		`${url}?redirect=1`,
	]) {
		expect(() => check(JSON.stringify({ url: other }))).toThrow();
	}
	expect(() => check(`{"url":"other","url":"${url}"}`)).toThrow();
	expect(() => check(JSON.stringify({ url, extra: true }))).toThrow();
	expect(() => check(' '.repeat(128) + JSON.stringify({ url }))).toThrow();
});
