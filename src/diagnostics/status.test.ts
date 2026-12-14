import { mkdirSync, renameSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
	antigravityConfig,
	claudeConfig,
	claudeInit,
	cursorConfig,
	stdioServer,
	vscodeConfig,
} from '../../tests/helpers/syntheticClient.ts';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { syntheticWorkspace } from '../../tests/helpers/syntheticWorkspace.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { SERVER_INFO } from '../version.ts';
import { agreement, collectStatus } from './status.ts';

it('does not merge VS Code formats or use launch settings to select a probe', async () => {
	const { home, config, nested, tree } = syntheticWorkspace();
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	vscodeConfig(nested, { notes: stdioServer('--workspace', nested, '--read-write') }, 'portable');
	const { file } = vscodeConfig(nested, {
		notes: { ...stdioServer('--workspace', tree), cwd: nested, env: { XDG_CONFIG_HOME: tree } },
	});
	const input = Readable.from([Buffer.from(JSON.stringify(claudeInit('notes')))]);
	const report = await collectStatus(
		{ client: { platform: 'vscode', file } },
		input,
		new AbortController().signal,
	);
	expect(report).toMatchObject({
		binding: 'unspecified',
		client: {
			format: 'editor-managed',
			registration: 'configured',
			mode: 'read-only',
			binding: 'unknown',
			connection: 'unknown',
		},
		probe: { state: 'untested' },
	});
	expect(report.registry).toBeUndefined();
	expect(input.readableDidRead).toBe(false);
	expect(JSON.stringify(report)).not.toMatch(/atlas|meridian|notes|private|lore-home-/i);
});

it('uses only the named Cursor file despite a global match and unsolicited status data', async () => {
	const { home, config, tree, nested } = syntheticWorkspace();
	cursorConfig(home, { notes: stdioServer('--workspace', tree, '--read-write') });
	const { file } = cursorConfig(nested, { notes: stdioServer('--workspace', nested) });
	const input = Readable.from([Buffer.from(JSON.stringify(claudeInit('notes')))]);
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const report = await collectStatus(
			{ client: { platform: 'cursor', file } },
			input,
			new AbortController().signal,
		);
		expect(report).toMatchObject({
			binding: 'unspecified',
			client: { registration: 'configured', mode: 'read-only', connection: 'unknown' },
			probe: { state: 'untested' },
		});
		expect(report.registry).toBeUndefined();
		expect(input.readableDidRead).toBe(false);
		expect(JSON.stringify(report)).not.toMatch(/atlas|meridian|notes|private|lore-home-/i);
	} finally {
		vi.unstubAllEnvs();
	}
});

it('ignores Antigravity file location, cwd, launch workspace and unsolicited stdin', async () => {
	const { home, config, tree, nested } = syntheticWorkspace();
	const { file } = antigravityConfig(nested, {
		'private-name': { ...stdioServer('--workspace', tree), cwd: tree },
	});
	const input = Readable.from([Buffer.from('{"event":"init"}')]);
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const report = await collectStatus(
			{ client: { platform: 'antigravity', file } },
			input,
			new AbortController().signal,
		);
		expect(report).toMatchObject({
			binding: 'unspecified',
			client: { registration: 'configured', binding: 'unknown', connection: 'unknown' },
			probe: { state: 'untested' },
		});
		expect(report.registry).toBeUndefined();
		expect(input.readableDidRead).toBe(false);
		expect(JSON.stringify(report)).not.toMatch(/atlas|meridian|private|lore-home-/i);
	} finally {
		vi.unstubAllEnvs();
	}
});

it('never selects a project from Claude environment, configuration or session metadata', async () => {
	const { home, config, tree, nested } = syntheticWorkspace();
	const { file } = claudeConfig(home, { notes: stdioServer('--workspace', nested) });
	const event = { ...claudeInit('notes'), cwd: tree };
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	vi.stubEnv('CLAUDE_PROJECT_DIR', nested);
	try {
		const report = await collectStatus(
			{ client: { platform: 'claude-code', file, stdin: true } },
			Readable.from([Buffer.from(JSON.stringify(event))]),
			new AbortController().signal,
		);
		expect(report).toMatchObject({
			binding: 'unspecified',
			client: { registration: 'configured', binding: 'unknown', connection: 'connected' },
			probe: { state: 'untested' },
		});
		expect(report.registry).toBeUndefined();
		expect(JSON.stringify(report)).not.toMatch(/atlas|meridian|notes|private|lore-home-/i);
	} finally {
		vi.unstubAllEnvs();
	}
});

it('withholds inferred project information if a new boundary appears during inspection', async () => {
	const { home, config, nested } = syntheticWorkspace();
	const input = new Readable({
		read() {
			mkdirSync(join(nested, '.git'));
			this.push(Buffer.from('{"location":{"directory":"/example"},"data":[]}'));
			this.push(null);
		},
	});
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const result = await collectStatus(
			{ workspace: nested, client: { platform: 'opencode', stdin: true } },
			input,
			new AbortController().signal,
		);
		expect(result.registry).toEqual({ state: 'failed', problem: 'unlinked' });
		expect(result.probe).toEqual({ state: 'untested' });
		expect(JSON.stringify(result)).not.toMatch(/atlas|meridian|read-write|lore-home-/i);
	} finally {
		vi.unstubAllEnvs();
	}
});

it('denies a root redirected while waiting for client evidence', async () => {
	const { home, config, directory } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const input = new Readable({
		read() {
			renameSync(atlas.docsRoot, `${atlas.docsRoot}-moved`);
			symlinkSync(other.docsRoot, atlas.docsRoot);
			this.push(Buffer.from('{"location":{"directory":"/example"},"data":[]}'));
			this.push(null);
		},
	});
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const result = await collectStatus(
			{ project: 'atlas', client: { platform: 'opencode', stdin: true } },
			input,
			new AbortController().signal,
		);
		expect(result).toMatchObject({
			client: { snapshot: 'supplied' },
			registry: { state: 'failed', problem: 'redirected' },
			probe: { state: 'untested' },
		});
	} finally {
		vi.unstubAllEnvs();
	}
});

it('keeps a missing registry distinct from a failed probe', async () => {
	const { home, config } = syntheticRegistry();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	try {
		const result = await collectStatus(
			{ project: 'atlas' },
			Readable.from([]),
			new AbortController().signal,
		);
		expect(result).toMatchObject({
			registry: { state: 'failed', problem: 'missing' },
			probe: { state: 'untested' },
		});
		expect(JSON.stringify(result)).not.toContain(home);
	} finally {
		vi.unstubAllEnvs();
	}
});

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
