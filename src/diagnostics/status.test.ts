import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { SERVER_INFO } from '../version.ts';
import { agreement, collectStatus } from './status.ts';

it('distinguishes an untested target from a binding failure without launching a probe', async () => {
	const { signal } = new AbortController();
	const input = Readable.from([]);
	const { policyPath, base } = syntheticProject();
	expect(await collectStatus({}, input, signal)).toMatchObject({
		binding: 'unspecified',
		probe: { state: 'untested' },
		agreement: 'unknown',
	});
	const result = await collectStatus({ binding: { policyPath, docsRoot: base } }, input, signal);
	expect(result).toMatchObject({ binding: 'conflicting root', probe: { state: 'untested' } });
	expect(JSON.stringify(result)).not.toContain(base);
});

it('compares observed versions rather than assuming the installation matches', () => {
	expect(agreement(undefined)).toBe('unknown');
	expect(agreement(SERVER_INFO.version)).toBe('matching');
	expect(agreement(`${SERVER_INFO.version}-different`)).toBe('mismatched');
});
