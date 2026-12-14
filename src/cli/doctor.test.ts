import { expect, it } from 'vitest';
import { render } from './output.ts';

it('retains observed versions in the report and separates actionable failures from stdout', () => {
	const result = render('doctor', {
		installation: { runtime: '24.0.0', compatible: true, entrypoint: true },
		binding: 'verified',
		probe: { state: 'available', version: '9.8.7', mode: 'read-only', tools: 5 },
		agreement: 'mismatched',
	});
	expect(result.code).toBe(1);
	expect(result.stdout).toContain('Probe server: lore 9.8.7');
	expect(result.stdout).toContain('Failures: 1');
	expect(result.stderr).toContain('Verify the checkout');
	expect(result.stdout).not.toContain('Verify the checkout');
});
