import { copyFileSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import root from '../../package.json' with { type: 'json' };
import { npmArtifact, npmHandoff } from '../../scripts/release/npm-dry-run.ts';
import { packageFilename, packageIntegrity } from '../../scripts/release/npmPackage.ts';
import { saveCandidate } from '../../scripts/release/package-npm.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

const version = '0.2.0';
const bytes = Buffer.from('synthetic verified bytes');
const integrity = packageIntegrity(bytes);
const env = {
	RELEASE_TAG: `v${version}`,
	TESTED_COMMIT: 'a'.repeat(40),
	PUBLISH_NPM: 'bootstrap',
	NPM_INTEGRITY: integrity,
};

it('cannot select a bootstrap artifact for publication, another commit or other bytes', () => {
	const artifact = npmArtifact(env);
	for (const change of [
		{ RELEASE_TAG: 'v0.2.1' },
		{ TESTED_COMMIT: 'b'.repeat(40) },
		{ PUBLISH_NPM: 'publish' },
		{ NPM_INTEGRITY: packageIntegrity(Buffer.from('new bytes')) },
	]) {
		expect(npmArtifact({ ...env, ...change })).not.toBe(artifact);
	}
	expect(() => npmArtifact({ ...env, PUBLISH_NPM: 'disabled' })).toThrow();
	expect(() => npmArtifact({ ...env, TESTED_COMMIT: '' })).toThrow();
	expect(() => npmArtifact({ ...env, RELEASE_TAG: 'v0.0.0' })).toThrow();
});

it.each(['true', 'false', undefined])('refuses an unresolved artifact method: %s', (value) => {
	expect(() => npmArtifact({ ...env, PUBLISH_NPM: value })).toThrow('method');
});

it('exports only the original bytes and version after smoke verification', () => {
	const { home } = syntheticRegistry();
	const filename = packageFilename(root.version);
	const candidate = { filename, bytes, integrity, version: root.version };
	const exported = saveCandidate(home, candidate);
	expect(npmHandoff(dirname(exported.path), root.version, exported.integrity)).toEqual({
		path: exported.path,
		integrity,
	});
	expect(() => saveCandidate(home, { ...candidate, bytes: Buffer.from('changed') })).toThrow();
	expect(() => saveCandidate(home, { ...candidate, version: '0.0.0-stage' })).toThrow();
});

it('accepts an identical download only with the expected version and smoke digest', () => {
	const { home } = syntheticRegistry();
	const original = join(home, 'candidate.tgz');
	writeFileSync(original, bytes);
	const download = join(home, 'download');
	mkdirSync(download);
	const path = join(download, packageFilename(version));
	copyFileSync(original, path);
	expect(npmHandoff(download, version, integrity)).toEqual({ path, integrity });
	expect(() => npmHandoff(download, '0.3.0', integrity)).toThrow('artifact');
	expect(() => npmHandoff(download, version, '')).toThrow('differs');
	writeFileSync(path, Buffer.alloc(bytes.length));
	expect(() => npmHandoff(download, version, integrity)).toThrow('differs');
});

it('rejects substituted links and additional files in the artifact', () => {
	const { home } = syntheticRegistry();
	const directory = join(home, 'download');
	mkdirSync(directory);
	const file = join(home, 'other');
	writeFileSync(file, bytes);
	const path = join(directory, packageFilename(version));
	symlinkSync(file, path);
	expect(() => npmHandoff(directory, version, integrity)).toThrow();
	unlinkSync(path);
	copyFileSync(file, path);
	writeFileSync(join(directory, 'extra'), bytes);
	expect(() => npmHandoff(directory, version, integrity)).toThrow();
});
