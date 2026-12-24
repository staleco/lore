import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { dryRunCode, reportDryRun, verifyDryRunCode } from '../../scripts/release/dry-run-code.ts';

const candidate = {
	GITHUB_REF: 'refs/heads/main',
	GITHUB_SHA: 'a'.repeat(40),
	INCREMENT: 'AUTO',
	RELEASE_TAG: 'v0.1.0',
	NPM_REQUESTED: 'true',
	PUBLISH_NPM: 'bootstrap',
	NPM_INTEGRITY: `sha512-${Buffer.alloc(64).toString('base64')}`,
};

function reporting() {
	const root = mkdtempSync(join(tmpdir(), 'lore-dry-run-'));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const path = join(root, 'summary.md');
	writeFileSync(path, '');
	const digest = 'd'.repeat(64);
	const env = {
		...candidate,
		DRY_RUN: 'true',
		GITHUB_STEP_SUMMARY: path,
		CANDIDATE_DIGEST: digest,
		DOCS_DIGEST: digest,
		AMD64_DIGEST: digest,
		ARM64_DIGEST: digest,
		NPM_DIGEST: digest,
	};
	return { env, log: vi.fn(), summary: () => readFileSync(path, 'utf8') };
}

it('reports both platforms and the same usable code in the summary, log and notice', () => {
	const { env, log, summary } = reporting();
	reportDryRun(env, log);
	const code = dryRunCode(candidate);
	const markdown = summary();
	expect(markdown).toContain('Intel macOS');
	expect(markdown).toContain(candidate.NPM_INTEGRITY);
	expect(markdown).toContain(candidate.PUBLISH_NPM);
	expect(markdown).toContain('NPM_BOOTSTRAP_TOKEN');
	expect(markdown).toContain('2FA');
	for (const label of [candidate.RELEASE_TAG, 'Cloudflare', 'linux/amd64', 'linux/arm64', code]) {
		expect(markdown).toContain(label);
	}
	expect(log).toHaveBeenCalledWith(`dry_run_code=${code}`);
	expect(log).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^::notice .*${code}$`)));
});

it.each([
	{ requested: 'true', method: 'publish', detail: 'OIDC' },
	{ requested: 'false', method: 'disabled', detail: 'Disabled' },
])('reports $method without asking for a staging token', ({ requested, method, detail }) => {
	const { env, log, summary } = reporting();
	reportDryRun({ ...env, NPM_REQUESTED: requested, PUBLISH_NPM: method }, log);
	expect(summary()).toContain(detail);
	expect(summary()).toContain(env.NPM_INTEGRITY);
	expect(summary()).not.toContain('NPM_BOOTSTRAP_TOKEN');
});

it('summarizes a verified topic branch without issuing a code or notice', () => {
	const { env, log, summary } = reporting();
	reportDryRun({ ...env, GITHUB_REF: 'refs/heads/topic' }, log);
	expect(summary()).toContain('linux/arm64');
	expect(summary()).toContain('`main`');
	expect(summary()).not.toMatch(/\b[a-f0-9]{16}\b/);
	expect(log).not.toHaveBeenCalled();
});

it('reports nothing for invalid dispatches or missing or mismatched checks', () => {
	const { env, log, summary } = reporting();
	for (const change of [
		{ DOCS_DIGEST: '' },
		{ AMD64_DIGEST: undefined },
		{ ARM64_DIGEST: 'b'.repeat(64) },
		{ NPM_DIGEST: 'e'.repeat(64) },
		{ NPM_DIGEST: undefined },
		{ NPM_INTEGRITY: 'sha512-invalid' },
		{ NPM_REQUESTED: 'false' },
		{ PUBLISH_NPM: 'disabled' },
		{ PUBLISH_NPM: '' },
		{ CANDIDATE_DIGEST: 'missing' },
		{ GITHUB_REF: 'refs/tags/main' },
		{ DRY_RUN: 'false' },
		{ INCREMENT: 'AUTO\n::notice::invalid' },
	]) {
		expect(() => reportDryRun({ ...env, ...change }, log)).toThrow();
	}
	expect(summary()).toBe('');
	expect(log).not.toHaveBeenCalled();
});

it('accepts a code copied into a fresh dispatch for the same candidate', () => {
	const code = dryRunCode({ ...candidate, GITHUB_RUN_ID: '100' });
	expect(code).toMatch(/^[a-f0-9]{16}$/);
	expect(() =>
		verifyDryRunCode({ ...candidate, GITHUB_RUN_ID: '101', DRY_RUN_CODE: code }),
	).not.toThrow();
});

it.each([
	{ GITHUB_SHA: 'b'.repeat(40) },
	{ INCREMENT: 'MINOR' },
	{ RELEASE_TAG: 'v0.1.1' },
	{ NPM_REQUESTED: 'false', PUBLISH_NPM: 'disabled' },
	{ PUBLISH_NPM: 'publish' },
	{ NPM_INTEGRITY: `sha512-${Buffer.alloc(64, 1).toString('base64')}` },
])('rejects a copied code after a change to %o', (change) => {
	const code = dryRunCode(candidate);
	expect(() => verifyDryRunCode({ ...candidate, ...change, DRY_RUN_CODE: code })).toThrow(
		'dry_run_code',
	);
});

it('rejects missing or incorrect confirmation without disclosing the expected code', () => {
	for (const DRY_RUN_CODE of [undefined, '', 'not-a-code', candidate.GITHUB_SHA]) {
		const verify = () => verifyDryRunCode({ ...candidate, DRY_RUN_CODE });
		expect(verify).toThrow('dry_run_code');
		expect(verify).not.toThrow(dryRunCode(candidate));
	}
});

it.each([
	{ GITHUB_REF: 'refs/heads/feature' },
	{ GITHUB_REF: 'refs/tags/main' },
	{ GITHUB_SHA: '' },
	{ INCREMENT: 'OTHER' },
	{ RELEASE_TAG: '' },
	{ RELEASE_TAG: 'v0.0.0' },
])('does not issue a code for an invalid candidate: %o', (change) => {
	expect(() => dryRunCode({ ...candidate, ...change })).toThrow();
});
