import { expect, it } from 'vitest';
import {
	dryRunCode,
	verifiedDryRunCode,
	verifyDryRunCode,
} from '../../scripts/release/dry-run-code.ts';

const candidate = {
	GITHUB_REF: 'refs/heads/main',
	GITHUB_SHA: 'a'.repeat(40),
	INCREMENT: 'AUTO',
	RELEASE_TAG: 'v0.1.0',
};

it('issues confirmation only after Pages and each Docker architecture verified the candidate', () => {
	const digest = 'd'.repeat(64);
	const verified = {
		...candidate,
		CANDIDATE_DIGEST: digest,
		PAGES_DIGEST: digest,
		AMD64_DIGEST: digest,
		ARM64_DIGEST: digest,
	};
	expect(verifiedDryRunCode(verified)).toBe(dryRunCode(candidate));
	expect(() => verifiedDryRunCode(candidate)).toThrow('Pages');
	for (const change of [
		{ PAGES_DIGEST: '' },
		{ AMD64_DIGEST: undefined },
		{ ARM64_DIGEST: 'b'.repeat(64) },
		{ CANDIDATE_DIGEST: 'missing' },
		{ GITHUB_REF: 'refs/heads/feature' },
	]) {
		expect(() => verifiedDryRunCode({ ...verified, ...change })).toThrow();
	}
});

it('accepts a code copied into a fresh dispatch for the same candidate', () => {
	const code = dryRunCode({ ...candidate, GITHUB_RUN_ID: '100' });
	expect(code).toMatch(/^[a-f0-9]{16}$/);
	expect(() =>
		verifyDryRunCode({ ...candidate, GITHUB_RUN_ID: '101', DRY_RUN_CODE: code }),
	).not.toThrow();
});

it.each([{ GITHUB_SHA: 'b'.repeat(40) }, { INCREMENT: 'MINOR' }, { RELEASE_TAG: 'v0.1.1' }])(
	'rejects a copied code after a change to %o',
	(change) => {
		const code = dryRunCode(candidate);
		expect(() => verifyDryRunCode({ ...candidate, ...change, DRY_RUN_CODE: code })).toThrow(
			'dry_run_code',
		);
	},
);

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
