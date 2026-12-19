import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runDualConsentVerification } from './dualConsentWrite.ts';

const SCRIPT = resolve(import.meta.dirname, 'dualConsentWrite.ts');

describe('dualConsentWrite verification runner', () => {
	it('refuses missing or unexpected flags without running any steps', () => {
		for (const bad of [[], ['--live'], ['--synthetic', '--extra']]) {
			expect(runDualConsentVerification(bad)).toEqual({
				mode: 'synthetic',
				outcome: 'refused',
				steps: {
					fixtures: 'not run',
					readOnlyDenial: 'not run',
					dualConsentWrite: 'not run',
					cleanup: 'not run',
				},
			});
		}

		const cliRefused = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', timeout: 10_000 });
		expect(cliRefused.status).toBe(2);
		expect(JSON.parse(cliRefused.stdout)).toMatchObject({ outcome: 'refused' });
	});

	it('verifies read-only denial, dual-consent write_doc/edit_doc, and cleanup end-to-end', () => {
		const report = runDualConsentVerification(['--synthetic']);
		expect(report).toEqual({
			mode: 'synthetic',
			outcome: 'pass',
			steps: {
				fixtures: 'pass',
				readOnlyDenial: 'pass',
				dualConsentWrite: 'pass',
				cleanup: 'pass',
			},
		});
		expect(JSON.stringify(report)).not.toMatch(/\/Users\/|\/home\/|\/var\/|\/tmp\//i);
	}, 20_000);
});
