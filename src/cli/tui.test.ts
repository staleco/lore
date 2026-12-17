import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { runTui } from './tui.ts';
import { tuiArguments } from './tuiArguments.ts';

const dirs: string[] = [];

function syntheticPolicy(): { dir: string; policyPath: string; docsRoot: string } {
	const dir = mkdtempSync(join(tmpdir(), 'lore-cli-tui-'));
	dirs.push(dir);
	const docsRoot = join(dir, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	const policyPath = join(dir, 'lore.config.json');
	writeFileSync(
		policyPath,
		JSON.stringify({
			docsRoot: './docs',
			allowedExtensions: ['.md'],
			excludedPaths: [],
			limits: {
				maxDocBytes: 65536,
				defaultListLimit: 10,
				maxListLimit: 100,
				defaultSearchLimit: 5,
				maxSearchLimit: 20,
				defaultMatchesPerFile: 2,
				maxMatchesPerFile: 5,
				maxLineSnippetChars: 120,
			},
			adr: { directory: 'decisions', digits: 4, bucketSize: null },
			categories: { decisions: 'Decisions.', root: 'Root.' },
			conventions: ['Synthetic test fixture.'],
		}),
		'utf8',
	);
	writeFileSync(join(docsRoot, 'overview.md'), '# Atlas\n', 'utf8');
	return { dir, policyPath, docsRoot };
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('tuiArguments', () => {
	it('accepts exactly one selector and optional --root with --config', () => {
		expect(parseCommand(['tui', '--workspace', '/example/atlas'])).toEqual({
			name: 'tui',
			command: { workspace: '/example/atlas' },
		});
		expect(tuiArguments(['--project', 'atlas'])).toEqual({ project: 'atlas' });
		expect(tuiArguments(['--config', '/example/atlas/lore.config.json'])).toEqual({
			config: '/example/atlas/lore.config.json',
		});
		expect(
			tuiArguments([
				'--config',
				'/example/atlas/lore.config.json',
				'--root',
				'/example/atlas/docs',
			]),
		).toEqual({
			config: '/example/atlas/lore.config.json',
			root: '/example/atlas/docs',
		});
	});

	it('rejects missing, conflicting or relative options', () => {
		expect(() => tuiArguments([])).toThrow(UsageError);
		expect(() => tuiArguments(['--workspace', '/example/atlas', '--project', 'atlas'])).toThrow(
			UsageError,
		);
		expect(() => tuiArguments(['--root', '/example/atlas/docs'])).toThrow(UsageError);
		expect(() => tuiArguments(['--config', 'relative/lore.config.json'])).toThrow(UsageError);
		expect(() => tuiArguments(['extra', '--project', 'atlas'])).toThrow(UsageError);
	});
});

describe('runTui', () => {
	it('refuses to run without an interactive terminal', () => {
		const { policyPath } = syntheticPolicy();
		const output = runTui({ config: policyPath }, { interactive: false });
		expect(output.code).toBe(1);
		expect(output.stdout).toBe('');
		expect(output.stderr).toContain('Interactive terminal required');
	});

	it('fails closed before launching when binding is invalid or unlinked', () => {
		let launched = false;
		const output = runTui(
			{ config: '/nonexistent/lore.config.json' },
			{
				interactive: true,
				resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' }),
				runner: () => {
					launched = true;
					return 0;
				},
			},
		);
		expect(launched).toBe(false);
		expect(output.code).toBe(1);
		expect(output.stderr).toContain('Could not bind');
	});

	it('reports build instructions when the optional TUI binary is unavailable', () => {
		const { policyPath } = syntheticPolicy();
		const output = runTui(
			{ config: policyPath },
			{ interactive: true, resolveBinary: () => undefined },
		);
		expect(output.code).toBe(1);
		expect(output.stderr).toContain('pnpm run build:tui');
	});

	it('launches the resolved binary with explicit node, server script and binding args', () => {
		const { policyPath, docsRoot } = syntheticPolicy();
		let receivedBinary = '';
		let receivedArgs: readonly string[] = [];
		const output = runTui(
			{ config: policyPath, root: docsRoot },
			{
				interactive: true,
				nodeBin: '/example/node',
				serverScript: '/example/src/mcp/server.ts',
				resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' }),
				runner: (binaryPath, args) => {
					receivedBinary = binaryPath;
					receivedArgs = args;
					return 0;
				},
			},
		);
		expect(output).toEqual({ code: 0, stdout: '', stderr: '' });
		expect(receivedBinary).toBe('/example/lore-tui');
		expect(receivedArgs).toEqual([
			'--node-bin',
			'/example/node',
			'--server-script',
			'/example/src/mcp/server.ts',
			'--config',
			policyPath,
			'--root',
			docsRoot,
		]);
		expect(receivedArgs).not.toContain('--read-write');
	});
});
