import { rmSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { verifyBinding } from '../projects/verifyBinding.ts';
import { installation } from './installation.ts';

it('checks runtime compatibility and the entrypoint independently', () => {
	const { base } = syntheticProject();
	expect(installation('22.0.0')).toMatchObject({ compatible: false, entrypoint: true });
	expect(installation('24.0.0', base)).toMatchObject({ compatible: true, entrypoint: false });
});

it('distinguishes a missing or invalid policy from a missing or conflicting root', () => {
	const { policyPath, docsRoot, base } = syntheticProject();
	expect(verifyBinding({ policyPath })).toEqual({
		state: 'verified',
		target: { policyPath, docsRoot },
	});
	expect(verifyBinding({ policyPath, docsRoot: base }).state).toBe('conflicting root');
	rmSync(docsRoot, { recursive: true });
	expect(verifyBinding({ policyPath }).state).toBe('unavailable root');
	writeFileSync(policyPath, 'sensitive malformed policy');
	expect(verifyBinding({ policyPath }).state).toBe('invalid policy');
	writeFileSync(policyPath, Buffer.alloc(1024 * 1024 + 1));
	expect(verifyBinding({ policyPath }).state).toBe('oversized policy');
	rmSync(policyPath);
	expect(verifyBinding({ policyPath }).state).toBe('missing policy');
});
