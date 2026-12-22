import { expect, it } from 'vitest';
import { dryRunCode, verifyDryRunCode } from '../../scripts/release/dry-run-code.ts';

const candidate = {
	GITHUB_REF: 'refs/heads/main',
	GITHUB_SHA: 'a'.repeat(40),
	INCREMENT: 'AUTO',
	RELEASE_TAG: 'v0.1.0',
};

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
