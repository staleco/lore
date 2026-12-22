import { copyFileSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import root from '../../package.json' with { type: 'json' };
import { npmCode, npmHandoff, npmSummary } from '../../scripts/release/npm-dry-run.ts';
import { packageFilename, packageIntegrity } from '../../scripts/release/npmPackage.ts';
import { saveCandidate } from '../../scripts/release/package-npm.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

const target = { tag: 'v0.2.0', version: '0.2.0', commit: 'a'.repeat(40), publish: false };
const bytes = Buffer.from('synthetic verified bytes');
const integrity = packageIntegrity(bytes);
const code = npmCode(target, integrity);

it('issues a separate npm code only for a tagged eligible dry run', () => {
	const result = npmSummary(target, integrity, true);
	expect(result.code).toMatch(/^[a-f0-9]{16}$/);
	expect(result.summary).toContain(code);
	expect(result.summary).toContain(integrity);
	expect(npmSummary(target, integrity, false).code).toBeUndefined();
	expect(npmSummary({ ...target, tag: '' }, integrity, true).code).toBeUndefined();
	expect(npmSummary({ ...target, publish: true }, integrity, true).code).toBeUndefined();
	expect(() => npmCode({ ...target, tag: 'v0.0.0' }, integrity)).toThrow();
	expect(() => npmCode(target, 'missing')).toThrow();
});

it('binds the confirmation to the release, commit and exact archive', () => {
	expect(npmCode({ ...target, version: '0.2.1', tag: 'v0.2.1' }, integrity)).not.toBe(code);
	expect(npmCode({ ...target, commit: 'b'.repeat(40) }, integrity)).not.toBe(code);
	expect(npmCode(target, packageIntegrity(Buffer.from('new bytes')))).not.toBe(code);
});

it('exports only the original bytes and version after smoke verification', () => {
	const { home } = syntheticRegistry();
	const filename = packageFilename(root.version);
	const candidate = { filename, bytes, integrity, version: root.version };
	const exported = saveCandidate(home, candidate);
	const branch = { ...target, tag: '', version: root.version };
	const env = { EXPECTED_INTEGRITY: exported.integrity };
	expect(npmHandoff(dirname(exported.path), branch, env)).toEqual({
		path: exported.path,
		integrity,
	});
	expect(() => saveCandidate(home, { ...candidate, bytes: Buffer.from('changed') })).toThrow();
	expect(() => saveCandidate(home, { ...candidate, version: '0.0.0-stage' })).toThrow();
});

it('accepts an identical download only with matching confirmation and smoke digest', () => {
	const { home } = syntheticRegistry();
	const original = join(home, 'candidate.tgz');
	writeFileSync(original, bytes);
	const download = join(home, 'download');
	mkdirSync(download);
	const path = join(download, packageFilename(target.version));
	copyFileSync(original, path);
	const live = { ...target, publish: true };
	const env = { EXPECTED_INTEGRITY: integrity, DRY_RUN_CODE: code };
	expect(npmHandoff(download, live, env)).toEqual({ path, integrity });
	expect(() => npmHandoff(download, live, { ...env, DRY_RUN_CODE: 'bad' })).toThrow('code');
	expect(() => npmHandoff(download, live, { ...env, EXPECTED_INTEGRITY: '' })).toThrow('differs');
	writeFileSync(path, Buffer.alloc(bytes.length));
	expect(() => npmHandoff(download, live, env)).toThrow('differs');
});

it('rejects substituted links and additional files in the artifact', () => {
	const { home } = syntheticRegistry();
	const directory = join(home, 'download');
	mkdirSync(directory);
	const file = join(home, 'other');
	writeFileSync(file, bytes);
	const env = { EXPECTED_INTEGRITY: integrity };
	const path = join(directory, packageFilename(target.version));
	symlinkSync(file, path);
	expect(() => npmHandoff(directory, target, env)).toThrow();
	unlinkSync(path);
	copyFileSync(file, path);
	writeFileSync(join(directory, 'extra'), bytes);
	expect(() => npmHandoff(directory, target, env)).toThrow();
});
