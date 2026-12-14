import { expect, it } from 'vitest';
import { statusLines } from './status.ts';

it('reports the configured mode without treating the fresh process as an active client', () => {
	const lines = statusLines({
		installation: { runtime: '24.0.0', compatible: true, entrypoint: true },
		client: {
			platform: 'opencode',
			scope: 'global',
			mode: 'read-write',
			connection: 'unknown',
			registration: 'configured',
			binding: 'same arguments',
			snapshot: 'not supplied',
		},
		registry: { id: 'atlas', state: 'verified', mode: 'read-write' },
		binding: 'verified',
		probe: { state: 'available', mode: 'read-only', version: '1.0.0' },
		agreement: 'mismatched',
	});
	expect(lines).toContain('Configured mode (arguments): read-write');
	expect(lines).toContain('Registered mode: read-write');
	expect(lines).toContain('Probe mode: read-only');
	expect(lines).toContain('Client connection (snapshot by name only): unknown');
});
