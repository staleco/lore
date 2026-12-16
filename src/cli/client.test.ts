import {
	existsSync,
	readFileSync,
	readdirSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { Readable } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { syntheticAdapter } from '../../tests/helpers/syntheticClient.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { run } from './run.ts';

it('previews by default and requires a single explicit apply flag', () => {
	for (const action of ['install', 'restore']) {
		expect(parseCommand([action, 'opencode'])).toEqual({
			name: 'client',
			command: { action, apply: false, experimental: false },
		});
		expect(parseCommand([action, 'opencode', '--apply'])).toMatchObject({
			command: { action, apply: true, experimental: false },
		});
	}
});

it.each([
	['install'],
	['install', 'unsupported'],
	['install', 'codex', '--apply'],
	['restore', 'codex'],
	['install', 'claude-code', '--apply'],
	['restore', 'claude-code'],
	['install', 'antigravity', '--apply'],
	['restore', 'antigravity'],
	['install', 'cursor', '--apply'],
	['restore', 'cursor'],
	['install', 'vscode', '--apply'],
	['restore', 'vscode'],
	['restore', 'unsupported', '--apply'],
	['restore', 'opencode', '--client-config=/other'],
	['restore', 'opencode', '--experimental'],
	['restore', 'opencode', '--apply', '--experimental'],
	['install', 'opencode', '--experimental', '--experimental', '--apply'],
	['install', 'opencode', '--experimental=false', '--apply'],
	['install', 'opencode', '--experimental', '--apply', '--read-write'],
	['install', 'opencode', '--apply', '--apply'],
	['install', 'opencode', '--workspace=/project'],
	['install', 'opencode', '--read-write'],
	['install', 'opencode', '--apply=false'],
])('rejects unsupported client commands before discovery: %s %s', (...args) => {
	expect(() => parseCommand(args)).toThrow(UsageError);
});

it('does not treat consent as proof of client compatibility', async () => {
	const { home, config } = syntheticRegistry();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	const input = Readable.from(['yes']);
	try {
		const result = await run(
			['install', 'opencode', '--apply'],
			input,
			new AbortController().signal,
		);
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).toContain('verified OpenCode');
		expect(result.stderr).toContain('--experimental --apply');
		expect(input.readableDidRead).toBe(false);
	} finally {
		vi.unstubAllEnvs();
	}
});

function setup() {
	const fixture = syntheticAdapter();
	vi.stubEnv('HOME', fixture.home);
	vi.stubEnv('XDG_CONFIG_HOME', fixture.config);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	function clientCommand(action: 'install' | 'restore', ...args: string[]) {
		return run([action, 'opencode', ...args], Readable.from([]), new AbortController().signal);
	}
	return { ...fixture, clientCommand };
}

it('requires both flags and restores only the global plugin and receipt', async () => {
	const { clientCommand, plugin, plugins, receipt, settings, file, app } = setup();
	const registry = readFileSync(file);
	const checkout = readdirSync(app);
	for (const args of [[], ['--experimental']]) {
		const preview = await clientCommand('install', ...args);
		expect(preview.code).toBe(0);
		expect(preview.stdout).toContain('--experimental --apply');
		expect(existsSync(plugins)).toBe(false);
		expect(existsSync(receipt)).toBe(false);
	}
	const added = await clientCommand('install', '--experimental', '--apply');
	expect(added).toMatchObject({ code: 0, stderr: '' });
	expect(added.stdout).toContain('unverified');
	const identities = () => [statSync(plugin).ino, statSync(receipt).ino];
	const original = identities();
	const repeat = await clientCommand('install', '--apply', '--experimental');
	expect(repeat.code).toBe(0);
	expect(repeat.stdout).toContain('already installed');
	expect((await clientCommand('restore')).code).toBe(0);
	expect(identities()).toEqual(original);
	expect(readFileSync(file)).toEqual(registry);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
	expect(readdirSync(app)).toEqual(checkout);
	expect((await clientCommand('restore', '--apply')).code).toBe(0);
	expect(existsSync(plugins)).toBe(false);
	expect(existsSync(receipt)).toBe(false);
	expect(readFileSync(file)).toEqual(registry);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
});

it('installs in an existing OpenCode directory without creating settings', async () => {
	const { clientCommand, client, settings } = setup();
	unlinkSync(settings.file);
	expect((await clientCommand('install', '--experimental', '--apply')).code).toBe(0);
	expect(readdirSync(client)).toEqual(['plugins']);
	expect((await clientCommand('restore', '--apply')).code).toBe(0);
	expect(readdirSync(client)).toEqual([]);
});

it('keeps conflicting registrations intact even with experimental consent', async () => {
	const { clientCommand, settings, plugins, receipt } = setup();
	const conflict = JSON.stringify({ mcp: { servers: { lore: { disabled: true } } } });
	writeFileSync(settings.file, conflict);
	const result = await clientCommand('install', '--experimental', '--apply');
	expect(result).toMatchObject({ code: 1, stdout: '' });
	expect(result.stderr).toContain('registration');
	expect(readFileSync(settings.file, 'utf8')).toBe(conflict);
	expect(existsSync(plugins)).toBe(false);
	expect(existsSync(receipt)).toBe(false);
});
