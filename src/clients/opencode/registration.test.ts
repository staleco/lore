import { expect, it } from 'vitest';
import { localServer } from '../../../tests/helpers/syntheticClient.ts';
import { registration } from './registration.ts';

const binding = { policyPath: '/atlas/policy.json' };
const notes = localServer(binding.policyPath);

it('recognizes an arbitrary label by its explicit command and compares arguments without I/O', () => {
	const config = { mcp: { servers: { notes, other: { type: 'remote' } } } };
	expect(registration(config, undefined, binding)).toEqual({
		name: 'notes',
		registration: 'configured',
		binding: 'same arguments',
		mode: 'read-only',
	});
	expect(registration(config, 'notes', { policyPath: '/other' }).binding).toBe(
		'different arguments',
	);
	expect(registration(config, 'missing').registration).toBe('missing');
});

it('requires selection for multiple registrations and preserves disabled mode', () => {
	const disabled = { ...localServer('/other', '--read-write'), disabled: true };
	const config = { mcp: { servers: { notes, disabled } } };
	expect(registration(config).registration).toBe('ambiguous');
	expect(registration(config, 'disabled')).toMatchObject({
		registration: 'disabled',
		mode: 'read-write',
	});
});

it('does not trust a familiar label, wrappers, substitutions or conflicting modes', () => {
	const inspect = (lore: object) => registration({ mcp: { servers: { lore } } });
	expect(inspect({ type: 'local', command: ['sh', 'unsafe'] }).registration).toBe('unknown');
	expect(inspect(localServer('/{env:SECRET}')).registration).toBe('unknown');
	expect(inspect(localServer('/{file:secret}')).registration).toBe('unknown');
	expect(inspect(localServer('/one', '--read-write', '--read-only')).registration).toBe('invalid');
	expect(registration({ mcp: { notes } }).registration).toBe('unknown');
	expect(registration({ mcp: { servers: [] } }).registration).toBe('invalid');
});
