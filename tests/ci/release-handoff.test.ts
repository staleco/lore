import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { packSnapshot } from '../../scripts/docs/snapshots/archive.ts';
import { sha256 } from '../../scripts/docs/snapshots/manifest.ts';
import { annotation, releaseAsset } from '../../scripts/docs/snapshots/provenance.ts';
import { dryRunCode } from '../../scripts/release/dry-run-code.ts';
import { handoffDigest, verifyHandoff } from '../../scripts/release/handoff.ts';
import { buildSnapshot } from './docs-fixtures.ts';

const version = 'v0.1.0';
const asset = releaseAsset(version);

function handoff() {
	const root = mkdtempSync(join(tmpdir(), 'lore-handoff-'));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const { directory, snapshot } = buildSnapshot(root, { version });
	const bytes = packSnapshot(directory, snapshot.sha256);
	const message = annotation({ ...snapshot, archive: sha256(bytes) });
	const source = join(root, 'source');
	mkdirSync(source);
	writeFileSync(join(source, asset), bytes);
	writeFileSync(join(source, 'annotation.txt'), `${message}\n`);
	writeFileSync(join(source, 'candidate.bundle'), 'synthetic commit bytes');
	writeFileSync(join(source, 'release-notes.md'), 'Synthetic release notes');
	const dispatch = {
		GITHUB_REF: 'refs/heads/main',
		GITHUB_SHA: 'b'.repeat(40),
		GITHUB_RUN_ATTEMPT: '1',
		DRY_RUN: 'false',
		INCREMENT: 'MINOR',
		RELEASE_TAG: version,
		TESTED_COMMIT: snapshot.commit,
		BASE: snapshot.base,
		INDEX: 'c'.repeat(64),
		NPM_REQUESTED: 'true',
		PUBLISH_NPM: 'publish',
		NPM_INTEGRITY: `sha512-${Buffer.alloc(64).toString('base64')}`,
		CANDIDATE_DIGEST: 'd'.repeat(64),
		NPM_DIGEST: 'd'.repeat(64),
	};
	const env = {
		...dispatch,
		DRY_RUN_CODE: dryRunCode(dispatch),
		EXPECTED_DIGEST: handoffDigest(source, dispatch),
	};
	const target = join(root, 'download');
	cpSync(source, target, { recursive: true });
	return { env, target };
}

it('accepts the same candidate on another runner and selects only the docs asset', () => {
	const { env, target } = handoff();
	expect(verifyHandoff(target, env)).toBe(join(target, asset));
});

it.each([asset, 'annotation.txt', 'candidate.bundle', 'release-notes.md', 'extra'])(
	'rejects changed or unexpected artifact content: %s',
	(name) => {
		const { env, target } = handoff();
		writeFileSync(join(target, name), 'replaced');
		expect(() => verifyHandoff(target, env)).toThrow();
	},
);

it('requires the original release identity, documentation result and independent digest', () => {
	const { env, target } = handoff();
	for (const change of [
		{ TESTED_COMMIT: env.GITHUB_SHA },
		{ BASE: '/' },
		{ INDEX: 'd'.repeat(64) },
		{ INDEX: '' },
		{ EXPECTED_DIGEST: '' },
		{ EXPECTED_DIGEST: 'e'.repeat(64) },
		{ NPM_DIGEST: '' },
		{ NPM_DIGEST: 'a'.repeat(64) },
		{ NPM_INTEGRITY: `sha512-${Buffer.alloc(64, 2).toString('base64')}` },
		{ NPM_REQUESTED: 'false' },
		{ NPM_REQUESTED: 'false', PUBLISH_NPM: 'disabled' },
		{ PUBLISH_NPM: undefined },
		{ PUBLISH_NPM: 'bootstrap' },
	]) {
		expect(() => verifyHandoff(target, { ...env, ...change })).toThrow();
	}
	rmSync(join(target, 'candidate.bundle'));
	expect(() => verifyHandoff(target, env)).toThrow('Incomplete');
});

it('refuses publication even with an intact artifact when dispatch checks fail', () => {
	const { env, target } = handoff();
	for (const change of [
		{ DRY_RUN: 'true' },
		{ DRY_RUN: '' },
		{ GITHUB_REF: 'refs/heads/topic' },
		{ GITHUB_SHA: 'f'.repeat(40) },
		{ INCREMENT: 'AUTO' },
		{ DRY_RUN_CODE: '' },
		{ GITHUB_RUN_ATTEMPT: '' },
		{ GITHUB_RUN_ATTEMPT: '2' },
	]) {
		expect(() => verifyHandoff(target, { ...env, ...change })).toThrow();
	}
});
