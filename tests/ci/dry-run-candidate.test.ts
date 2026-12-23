import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { WORKSPACE_MANIFESTS } from '../../scripts/ci/check-hygiene.ts';
import { pinCandidate, restoreCandidate } from '../../scripts/release/dry-run-candidate.ts';

const env = {
	DRY_RUN: 'true',
	GITHUB_REF: 'refs/heads/topic',
	GITHUB_SHA: 'a'.repeat(40),
	RELEASE_TAG: 'v0.1.0',
	PREVIOUS_VERSION: '0.0.0',
};
const files = ['package.json', ...WORKSPACE_MANIFESTS];
let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-candidate-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function checkout(version: string) {
	const dir = mkdtempSync(join(root, 'checkout-'));
	for (const file of files) {
		const path = join(dir, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, JSON.stringify({ name: file, version, private: true }));
	}
	return dir;
}

function contents(dir: string) {
	return files.map((file) => readFileSync(join(dir, file), 'utf8'));
}

it('reproduces the first release manifests in independent checkouts before building', () => {
	const prepared = checkout('0.1.0');
	const digest = pinCandidate(prepared, env);
	for (const runner of [checkout('0.0.0'), checkout('0.0.0')]) {
		const previous = restoreCandidate(runner, { ...env, CANDIDATE_DIGEST: digest });
		expect(previous).toBe('0.0.0');
		expect(contents(runner).map((raw) => JSON.parse(raw))).toEqual(
			contents(prepared).map((raw) => JSON.parse(raw)),
		);
	}
});

it('rejects mismatched inputs and live requests before writing any manifest', () => {
	const CANDIDATE_DIGEST = pinCandidate(checkout('0.1.0'), env);
	const runner = checkout('0.0.0');
	const original = contents(runner);
	for (const change of [
		{ DRY_RUN: 'false' },
		{ GITHUB_REF: 'refs/tags/v0.1.0' },
		{ GITHUB_SHA: 'b'.repeat(40) },
		{ RELEASE_TAG: 'v0.2.0' },
		{ RELEASE_TAG: 'v0.1.0-rc.1' },
		{ CANDIDATE_DIGEST: '' },
	]) {
		expect(() => restoreCandidate(runner, { ...env, CANDIDATE_DIGEST, ...change })).toThrow();
		expect(contents(runner)).toEqual(original);
	}
});

it('allows only the npm check to restore a fresh main release before publication', () => {
	const live = {
		...env,
		DRY_RUN: 'false',
		GITHUB_EVENT_NAME: 'workflow_dispatch',
		GITHUB_REF: 'refs/heads/main',
		GITHUB_RUN_ATTEMPT: '1',
	};
	const prepared = checkout('0.1.0');
	const CANDIDATE_DIGEST = pinCandidate(prepared, live);
	expect(CANDIDATE_DIGEST).toBe(pinCandidate(prepared, { ...live, DRY_RUN: 'true' }));
	const target = { ...live, CANDIDATE_DIGEST };
	const runner = checkout('0.0.0');
	const original = contents(runner);
	expect(() => restoreCandidate(runner, target)).toThrow();
	for (const change of [
		{ GITHUB_REF: 'refs/heads/topic' },
		{ GITHUB_EVENT_NAME: 'push' },
		{ GITHUB_RUN_ATTEMPT: '2' },
		{ CANDIDATE_DIGEST: '' },
	]) {
		expect(() => restoreCandidate(runner, { ...target, ...change }, 'npm')).toThrow();
		expect(contents(runner)).toEqual(original);
	}
	restoreCandidate(runner, target, 'npm');
	expect(contents(runner).map((s) => JSON.parse(s))).toEqual(
		contents(prepared).map((s) => JSON.parse(s)),
	);
});

it('pins the previous version and workspace contents as well as the proposed version', () => {
	const prepared = checkout('0.1.0');
	const CANDIDATE_DIGEST = pinCandidate(prepared, { ...env, PREVIOUS_VERSION: '0.0.9' });
	const restore = (dir: string) => restoreCandidate(dir, { ...env, CANDIDATE_DIGEST });
	expect(() => restore(checkout('0.0.0'))).toThrow('mismatch');
	expect(() => restore(checkout('0.1.0'))).toThrow('newer');
	const runner = checkout('0.0.9');
	writeFileSync(join(runner, 'site/package.json'), '{"version":"0.0.9","private":true}');
	expect(() => restore(runner)).toThrow('mismatch');
	expect(() => pinCandidate(prepared, { ...env, RELEASE_TAG: 'v0.2.0' })).toThrow('disagree');
});
