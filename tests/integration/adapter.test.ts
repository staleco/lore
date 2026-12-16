import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { changeAdapter } from '../../src/clients/opencode/installation.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import { snapshot, syntheticAdapter } from '../helpers/syntheticClient.ts';

it('previews installation, blocks unverified clients and rejects noninteractive overrides', async () => {
	const { home, directory, plugins, settings } = syntheticAdapter();
	const preview = await cliProcess(home, ['install', 'opencode']);
	expect(preview).toMatchObject({ code: 0, stderr: '' });
	expect(preview.stdout).toContain('Preview:');
	const denied = await cliProcess(home, ['install', 'opencode', '--apply'], 'yes\n');
	expect(denied).toMatchObject({ code: 1, stdout: '' });
	const unsupported = await cliProcess(home, ['install', 'other', '--apply']);
	expect(unsupported).toMatchObject({ code: 2, stdout: '' });
	expect(JSON.stringify([preview, denied, unsupported])).not.toContain(home);
	expect(existsSync(plugins)).toBe(false);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
}, 15_000);

it('separates disk, static, probe and snapshot evidence and restores only after consent', async () => {
	const { directory, home, nested, plugins, settings } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	const report = await cliProcess(
		home,
		['status', '--platform', 'opencode', '--workspace', nested, '--client-status-stdin'],
		JSON.stringify(snapshot('lore')),
	);
	expect(report.code).toBe(0);
	expect(report.stderr).toContain('WARN: Client snapshot (registration name only): unknown');
	expect(report.stdout).toContain('OpenCode adapter (disk): installed');
	expect(report.stdout).toContain('Adapter restoration: eligible');
	expect(report.stdout).toContain('OpenCode registration (global only): missing');
	expect(report.stdout).toContain('Location registration (plugin): unknown');
	expect(report.stdout).toContain('Client connection (snapshot by name only): unknown');
	expect(report.stdout).toContain('Probe mode: read-only');
	expect(report.stdout).not.toContain(home);
	const restore = ['restore', 'opencode'];
	expect((await cliProcess(home, restore)).stdout).toContain('Preview:');
	expect(existsSync(plugins)).toBe(true);
	expect((await cliProcess(home, [...restore, '--apply'])).code).toBe(0);
	expect(existsSync(plugins)).toBe(false);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
}, 20_000);

it('requires an explicit generated name for dynamic snapshot evidence and keeps it private', async () => {
	const { directory, home } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	const name = `lore_${'a'.repeat(32)}`;
	const args = ['status', '--platform', 'opencode', '--client-status-stdin'];
	const status = JSON.stringify(snapshot(name));
	const unknown = await cliProcess(home, args, status);
	const exact = await cliProcess(home, [...args, '--server', name], status);
	expect(unknown.stdout).toContain('Client connection (snapshot by name only): unknown');
	expect(exact.stdout).toContain('Client connection (snapshot by name only): connected');
	expect(exact.stdout).toContain('Location registration (plugin): unknown');
	expect(JSON.stringify([unknown, exact])).not.toContain(name);
}, 15_000);

it('keeps modified plugin bytes private and refuses automatic restoration', async () => {
	const { directory, home, plugin } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	writeFileSync(plugin, 'private override');
	const report = await cliProcess(home, ['doctor', '--platform', 'opencode']);
	const restore = await cliProcess(home, ['restore', 'opencode', '--apply']);
	expect(report.code).toBe(1);
	expect(report.stdout).toContain('Adapter restoration: blocked');
	expect(restore).toMatchObject({ code: 1, stdout: '' });
	expect(JSON.stringify([report, restore])).not.toContain('private override');
	expect(readFileSync(plugin, 'utf8')).toBe('private override');
}, 15_000);
