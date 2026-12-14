import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { createProjectSession } from './projectSession.ts';

it('binds equivalent canonical paths read-only and freezes policy data', () => {
	const { base, docsRoot, policyPath } = syntheticProject();
	const alias = join(base, 'alias');
	symlinkSync(docsRoot, alias);
	const session = createProjectSession({ policyPath, docsRoot: alias });
	expect(session).toMatchObject({ docsRoot, readOnly: true });
	expect(Object.isFrozen(session)).toBe(true);
	expect(Object.isFrozen(session.policy.limits)).toBe(true);
	expect(Object.isFrozen(session.policy.excludedPaths)).toBe(true);
});

it('rejects conflicting or missing explicit roots before binding', () => {
	const { policyPath, base } = syntheticProject();
	const { docsRoot } = syntheticProject('Meridian');
	expect(() => createProjectSession({ policyPath, docsRoot })).toThrow('Conflicting');
	expect(() => createProjectSession({ policyPath, docsRoot: join(base, 'missing') })).toThrow();
});
