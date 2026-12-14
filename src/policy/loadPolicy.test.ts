import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticPolicy, syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { loadPolicy } from './loadPolicy.ts';
import { validatePolicy } from './validation.ts';

it('anchors the root to a policy outside the launch directory', () => {
	const { docsRoot, policyPath } = syntheticProject();
	expect(loadPolicy(policyPath).docsRoot).toBe(docsRoot);
	expect(() => loadPolicy('policy.json')).toThrow('absolute');
});

it('rejects a policy in its own served tree', () => {
	const { docsRoot, policy } = syntheticProject();
	const exposed = join(docsRoot, 'policy.json');
	writeFileSync(exposed, JSON.stringify({ ...policy, docsRoot: '.' }));
	expect(() => loadPolicy(exposed)).toThrow('outside');
});

it('does not echo malformed policy contents into the public error message', () => {
	const { policyPath } = syntheticProject();
	writeFileSync(policyPath, 'invalid project data');
	expect(() => loadPolicy(policyPath)).toThrow(/^Invalid policy JSON\.$/);
});

it.each([
	{ allowedExtensions: ['.md', '.json'] },
	{ excludedPaths: ['../other'] },
	{ limits: { ...syntheticPolicy().limits, maxListLimit: 1 } },
	{ limits: { ...syntheticPolicy().limits, maxDocBytes: -1 } },
	{ adr: { ...syntheticPolicy().adr, digits: 1.5 } },
	{ adr: { ...syntheticPolicy().adr, directory: '../notes' } },
	{ categories: { notes: null } },
])('rejects malformed policy data: %j', (override) => {
	expect(() => validatePolicy({ ...syntheticPolicy(), ...override })).toThrow('Invalid policy');
});
