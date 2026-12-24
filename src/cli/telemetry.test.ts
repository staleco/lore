import {
	chmodSync,
	existsSync,
	linkSync,
	readFileSync,
	readdirSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { createTelemetry } from '../telemetry/telemetry.ts';
import { run } from './run.ts';
import { runTelemetry } from './telemetry.ts';

const token = `phc_${'a'.repeat(44)}`;

function fixture() {
	const box = syntheticRegistry();
	const env = { HOME: box.home, XDG_CONFIG_HOME: box.config, POSTHOG_PROJECT_TOKEN: token };
	return { ...box, env, preference: join(box.directory, 'telemetry') };
}

afterEach(() => vi.unstubAllEnvs());

it('opts out before init and applies the saved decision to newly created collectors', async () => {
	const { home, config, file, env, preference } = fixture();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	vi.stubEnv('POSTHOG_PROJECT_TOKEN', token);
	vi.stubEnv('POSTHOG_TELEMETRY', undefined);
	vi.stubEnv('DO_NOT_TRACK', undefined);
	vi.stubEnv('VITEST', undefined);
	const capture = vi.fn();
	const invoke = (...argv: string[]) =>
		run(argv, Readable.from([]), new AbortController().signal, capture);
	expect((await invoke('telemetry', 'status')).stdout).toContain('Telemetry: enabled (default)');
	for (const args of [[], ['unknown'], ['disable', '--json'], ['enable', 'extra']]) {
		expect(await invoke('telemetry', ...args)).toMatchObject({ code: 2, stdout: '' });
	}
	await invoke('help', 'telemetry');
	await invoke('telemetry', 'disable', '--help');
	expect(readdirSync(home)).toEqual([]);
	expect((await invoke('telemetry', 'disable')).code).toBe(0);
	const status = await invoke('telemetry', 'status');
	expect(status.stdout).toContain('Telemetry: disabled (saved preference)');
	expect(status.stdout).not.toContain(token);
	expect(createTelemetry({ ...env })).toBeUndefined();
	expect(existsSync(file)).toBe(false);
	expect(statSync(preference).mode & 0o777).toBe(0o600);
	const before = statSync(preference).ino;
	expect((await invoke('telemetry', 'disable')).code).toBe(0);
	expect(statSync(preference).ino).toBe(before);
	expect((await invoke('telemetry', 'enable')).stdout).toContain('Saved preference: enabled');
	expect(createTelemetry({ ...env })).toBeDefined();
	expect(capture).not.toHaveBeenCalled();
});

it('reports the effective environment separately from the saved choice', () => {
	const { env, home } = fixture();
	const forced = { ...env, POSTHOG_TELEMETRY: '1' };
	const result = runTelemetry('disable', forced);
	expect(result.stdout).toContain('Telemetry: enabled (POSTHOG_TELEMETRY=1)');
	expect(result.stdout).toContain('Saved preference: disabled');
	expect(createTelemetry(forced)).toBeDefined();
	expect(createTelemetry({ ...forced, DO_NOT_TRACK: '1' })).toBeUndefined();
	expect(createTelemetry(env)).toBeUndefined();
	const off = { ...env, POSTHOG_TELEMETRY: '0' };
	expect(runTelemetry('enable', off).stdout).toContain('Telemetry: disabled (POSTHOG_TELEMETRY)');
	expect(createTelemetry(off)).toBeUndefined();
	expect(createTelemetry(env)).toBeDefined();
	expect(runTelemetry('status', { HOME: home }).stdout).toContain('no valid project token');
	expect(createTelemetry({ ...forced, POSTHOG_PROJECT_TOKEN: '' })).toBeUndefined();
});

it('preserves mappings and a competing lock on a failed preference update', () => {
	const { directory, file, lock, env } = fixture();
	initializeRegistry(directory);
	const before = readFileSync(file);
	expect(runTelemetry('disable', env).code).toBe(0);
	writeFileSync(lock, 'another writer');
	expect(runTelemetry('enable', env)).toMatchObject({ code: 1, stdout: '' });
	expect(createTelemetry(env)).toBeUndefined();
	expect(readFileSync(lock, 'utf8')).toBe('another writer');
	expect(readFileSync(file)).toEqual(before);
});

it.each(['invalid', 'oversized', 'symlink', 'hardlink', 'permissions'])(
	'fails closed on %s storage without overwriting it or disclosing data',
	(kind) => {
		const { env, home, preference } = fixture();
		expect(runTelemetry('enable', env).code).toBe(0);
		if (kind === 'invalid') writeFileSync(preference, 'secret');
		if (kind === 'oversized') writeFileSync(preference, 'x'.repeat(100));
		if (kind === 'permissions') chmodSync(preference, 0o644);
		if (kind === 'hardlink') linkSync(preference, join(home, 'alias'));
		if (kind === 'symlink') {
			const other = syntheticRegistry();
			initializeRegistry(other.directory);
			symlinkSync(preference, join(other.directory, 'telemetry'));
			env.XDG_CONFIG_HOME = other.config;
		}
		const before = readFileSync(preference);
		expect(createTelemetry(env)).toBeUndefined();
		expect(createTelemetry({ ...env, POSTHOG_TELEMETRY: '1' })).toBeUndefined();
		for (const action of ['status', 'disable'] as const) {
			const result = runTelemetry(action, env);
			expect(result).toMatchObject({ code: 1, stdout: '' });
			expect(result.stderr).toContain('POSTHOG_TELEMETRY=0');
			expect(result.stderr).not.toContain(home);
			expect(result.stderr).not.toContain('secret');
		}
		expect(readFileSync(preference)).toEqual(before);
	},
);
