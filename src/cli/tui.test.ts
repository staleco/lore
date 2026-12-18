import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { resolveOptionalTuiBinary, runTui } from './tui.ts';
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
	it('accepts browse selectors, onboard subcommand and optional --debug flag', () => {
		expect(parseCommand(['tui', '--workspace', '/example/atlas'])).toEqual({
			name: 'tui',
			command: { mode: 'browse', debug: false, workspace: '/example/atlas' },
		});
		expect(tuiArguments(['--project', 'atlas', '--debug'])).toEqual({
			mode: 'browse',
			debug: true,
			project: 'atlas',
		});
		expect(
			tuiArguments([
				'--config',
				'/example/atlas/lore.config.json',
				'--root',
				'/example/atlas/docs',
			]),
		).toEqual({
			mode: 'browse',
			debug: false,
			config: '/example/atlas/lore.config.json',
			root: '/example/atlas/docs',
		});
		expect(tuiArguments(['onboard'])).toEqual({ mode: 'onboard', debug: false });
		expect(tuiArguments(['onboard', '--debug'])).toEqual({ mode: 'onboard', debug: true });
	});

	it('rejects missing, conflicting, relative or invalid onboard options', () => {
		expect(() => tuiArguments([])).toThrow(UsageError);
		expect(() => tuiArguments(['--workspace', '/example/atlas', '--project', 'atlas'])).toThrow(
			UsageError,
		);
		expect(() => tuiArguments(['--root', '/example/atlas/docs'])).toThrow(UsageError);
		expect(() => tuiArguments(['--config', 'relative/lore.config.json'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--project', 'atlas'])).toThrow(UsageError);
		expect(() => tuiArguments(['extra', '--project', 'atlas'])).toThrow(UsageError);
	});
});

describe('runTui', () => {
	it('returns undefined cleanly when the optional TUI package resolver is absent', async () => {
		await expect(
			resolveOptionalTuiBinary('/nonexistent/resolveBinary.ts'),
		).resolves.toBeUndefined();
	});

	it('refuses to run without an interactive terminal', async () => {
		const { policyPath } = syntheticPolicy();
		const output = await runTui(
			{ mode: 'browse', debug: false, config: policyPath },
			{ interactive: false },
		);
		expect(output.code).toBe(1);
		expect(output.stdout).toBe('');
		expect(output.stderr).toContain('Interactive terminal required');
	});

	it('fails closed before launching when binding is invalid or unlinked', async () => {
		let launched = false;
		const output = await runTui(
			{ mode: 'browse', debug: false, config: '/nonexistent/lore.config.json' },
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

	it('reports build instructions when the optional TUI binary is unavailable', async () => {
		const output = await runTui(
			{ mode: 'onboard', debug: false },
			{ interactive: true, resolveBinary: () => undefined },
		);
		expect(output.code).toBe(1);
		expect(output.stderr).toContain('pnpm run build:tui');
	});

	it('launches browse mode with explicit node, server script, binding and optional --debug', async () => {
		const { policyPath, docsRoot } = syntheticPolicy();
		let receivedBinary = '';
		let receivedArgs: readonly string[] = [];
		const output = await runTui(
			{ mode: 'browse', debug: true, config: policyPath, root: docsRoot },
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
			'--mode',
			'browse',
			'--node-bin',
			'/example/node',
			'--server-script',
			'/example/src/mcp/server.ts',
			'--config',
			policyPath,
			'--root',
			docsRoot,
			'--debug',
		]);
		expect(receivedArgs).not.toContain('--read-write');
	});

	it('launches onboard mode with explicit node and cli script', async () => {
		let receivedArgs: readonly string[] = [];
		const output = await runTui(
			{ mode: 'onboard', debug: true },
			{
				interactive: true,
				nodeBin: '/example/node',
				cliScript: '/example/src/cli/main.ts',
				resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' }),
				runner: (_binaryPath, args) => {
					receivedArgs = args;
					return 0;
				},
			},
		);
		expect(output).toEqual({ code: 0, stdout: '', stderr: '' });
		expect(receivedArgs).toEqual([
			'--mode',
			'onboard',
			'--node-bin',
			'/example/node',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--debug',
		]);
	});
});
