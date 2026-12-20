import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { setDiscoveryMode } from '../registry/discovery.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { resolveOptionalTuiBinary, runTui } from './tui.ts';
import { tuiArguments } from './tuiArguments.ts';

const dirs: string[] = [];

function syntheticPolicy(baseDir?: string): { dir: string; policyPath: string; docsRoot: string } {
	const rawDir = baseDir ?? mkdtempSync(join(tmpdir(), 'lore-cli-tui-'));
	if (baseDir) mkdirSync(rawDir, { recursive: true });
	else dirs.push(rawDir);
	const docsRoot = join(rawDir, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	const policyPath = join(rawDir, 'lore.config.json');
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
	return {
		dir: realpathSync.native(rawDir),
		policyPath: realpathSync.native(policyPath),
		docsRoot: realpathSync.native(docsRoot),
	};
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
		expect(tuiArguments(['onboard', '--workspace', '/example/atlas', '--debug'])).toEqual({
			mode: 'onboard',
			debug: true,
			workspace: '/example/atlas',
		});
	});

	it('rejects missing, conflicting, relative or invalid onboard options', () => {
		expect(() => tuiArguments([])).toThrow(UsageError);
		expect(() => tuiArguments(['--workspace', '/example/atlas', '--project', 'atlas'])).toThrow(
			UsageError,
		);
		expect(() => tuiArguments(['--root', '/example/atlas/docs'])).toThrow(UsageError);
		expect(() => tuiArguments(['--config', 'relative/lore.config.json'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--project', 'atlas'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--workspace', 'relative/atlas'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--workspace', '/example/.git'])).toThrow(UsageError);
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
		expect(receivedArgs).not.toContain('--cli-script');
		expect(receivedArgs).not.toContain('--project');
	});

	it('forwards --cli-script and selector in registered --workspace and --project browse modes', async () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = syntheticPolicy(join(home, 'atlas'));
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.dir],
		});

		let workspaceArgs: readonly string[] = [];
		const wsOut = await runTui(
			{ mode: 'browse', debug: false, workspace: atlas.dir },
			{
				directory,
				interactive: true,
				nodeBin: '/example/node',
				serverScript: '/example/src/mcp/server.ts',
				cliScript: '/example/src/cli/main.ts',
				resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' }),
				runner: (_bin, args) => {
					workspaceArgs = args;
					return 0;
				},
			},
		);
		expect(wsOut).toEqual({ code: 0, stdout: '', stderr: '' });
		expect(workspaceArgs).toEqual([
			'--mode',
			'browse',
			'--node-bin',
			'/example/node',
			'--server-script',
			'/example/src/mcp/server.ts',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--workspace',
			atlas.dir,
		]);

		let projectArgs: readonly string[] = [];
		const projOut = await runTui(
			{ mode: 'browse', debug: false, project: 'atlas' },
			{
				directory,
				interactive: true,
				nodeBin: '/example/node',
				serverScript: '/example/src/mcp/server.ts',
				cliScript: '/example/src/cli/main.ts',
				resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' }),
				runner: (_bin, args) => {
					projectArgs = args;
					return 0;
				},
			},
		);
		expect(projOut).toEqual({ code: 0, stdout: '', stderr: '' });
		expect(projectArgs).toEqual([
			'--mode',
			'browse',
			'--node-bin',
			'/example/node',
			'--server-script',
			'/example/src/mcp/server.ts',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--project',
			'atlas',
			'--config',
			atlas.policyPath,
			'--root',
			atlas.docsRoot,
		]);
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

	it('fails closed on onboard --workspace when discovery is disabled, missing, or policy invalid', async () => {
		const { directory, file, home } = syntheticRegistry();
		const atlas = syntheticPolicy(join(home, 'atlas'));
		let launched = false;
		const common = {
			directory,
			interactive: true,
			resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' as const }),
			runner: () => {
				launched = true;
				return 0;
			},
		};

		const uninit = await runTui({ mode: 'onboard', debug: false, workspace: atlas.dir }, common);
		expect(uninit.code).toBe(1);
		expect(uninit.stderr).toContain('lore init');
		expect(launched).toBe(false);

		initializeRegistry(directory);
		const inodeBefore = statSync(file).ino;
		const disabled = await runTui({ mode: 'onboard', debug: false, workspace: atlas.dir }, common);
		expect(disabled.code).toBe(1);
		expect(disabled.stderr).toContain('lore discovery set assisted');
		expect(statSync(file).ino).toBe(inodeBefore);
		expect(launched).toBe(false);

		setDiscoveryMode(directory, 'assisted');
		const brokenDir = join(home, 'broken');
		mkdirSync(brokenDir, { recursive: true });
		writeFileSync(join(brokenDir, 'lore.config.json'), '{bad', 'utf8');
		const invalid = await runTui({ mode: 'onboard', debug: false, workspace: brokenDir }, common);
		expect(invalid.code).toBe(1);
		expect(invalid.stderr).toContain('Invalid lore.config.json');
		expect(launched).toBe(false);
	});

	it('prefills onboard --workspace across registerable, existing, docs-only, empty and linked states', async () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		setDiscoveryMode(directory, 'assisted');
		const atlas = syntheticPolicy(join(home, 'atlas'));
		const calls: (readonly string[])[] = [];
		const baseOptions = {
			directory,
			interactive: true,
			nodeBin: '/example/node',
			cliScript: '/example/src/cli/main.ts',
			resolveBinary: () => ({ path: '/example/lore-tui', source: 'local-build' as const }),
			runner: (_bin: string, args: readonly string[]) => {
				calls.push(args);
				return 0;
			},
		};

		const registerable = await runTui(
			{ mode: 'onboard', debug: false, workspace: atlas.dir },
			baseOptions,
		);
		expect(registerable.code).toBe(0);
		expect(calls.at(-1)).toEqual([
			'--mode',
			'onboard',
			'--node-bin',
			'/example/node',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--prefill-action',
			'add',
			'--prefill-id',
			'atlas',
			'--prefill-config',
			atlas.policyPath,
			'--prefill-repo',
			atlas.dir,
		]);

		addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
		const existing = await runTui(
			{ mode: 'onboard', debug: false, workspace: atlas.dir },
			baseOptions,
		);
		expect(existing.code).toBe(0);
		expect(calls.at(-1)).toEqual([
			'--mode',
			'onboard',
			'--node-bin',
			'/example/node',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--prefill-action',
			'link',
			'--prefill-id',
			'atlas',
			'--prefill-repo',
			atlas.dir,
		]);

		const docsOnly = join(home, 'notes-only');
		mkdirSync(join(docsOnly, 'docs'), { recursive: true });
		const docsResult = await runTui(
			{ mode: 'onboard', debug: false, workspace: docsOnly },
			baseOptions,
		);
		expect(docsResult.code).toBe(0);
		expect(calls.at(-1)).toEqual([
			'--mode',
			'onboard',
			'--node-bin',
			'/example/node',
			'--cli-script',
			'/example/src/cli/main.ts',
			'--prefill-action',
			'link',
			'--prefill-repo',
			realpathSync.native(docsOnly),
		]);
		expect(calls.at(-1)).not.toContain('atlas');

		const linkedRepo = syntheticPolicy(join(home, 'meridian'));
		addProject(directory, {
			id: 'meridian',
			policyPath: linkedRepo.policyPath,
			repositories: [linkedRepo.dir],
		});
		const countBeforeLinked = calls.length;
		const linked = await runTui(
			{ mode: 'onboard', debug: false, workspace: linkedRepo.dir },
			baseOptions,
		);
		expect(linked).toEqual({
			code: 0,
			stdout: 'Workspace already linked.\nProject: meridian\n',
			stderr: '',
		});
		expect(calls.length).toBe(countBeforeLinked);
	});
});
