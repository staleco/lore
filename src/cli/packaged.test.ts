import { readdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { registration } from '../clients/opencode/registration.ts';
import { MCP_ENTRYPOINT } from '../diagnostics/installation.ts';
import { RUNTIME } from '../runtime.ts';
import { run } from './run.ts';

vi.mock(import('../runtime.ts'), async (original) => {
	const { runtimeLayout } = await original();
	return {
		runtimeLayout,
		RUNTIME: runtimeLayout('/example/Mac Tools/node_modules/@staleco/lore/src/runtime.js'),
	};
});

it('recognizes only a direct Node launch from this package as a verified launch shape', () => {
	const base = '/example/Mac Tools/node_modules/@staleco/lore/src';
	expect(RUNTIME.cli).toBe(`${base}/cli/main.js`);
	expect(MCP_ENTRYPOINT).toBe(`${base}/mcp/server.js`);
	function inspect(...command: string[]) {
		const atlas = { type: 'local', command: [...command, '--workspace', '/example/atlas'] };
		return registration({ mcp: { servers: { atlas } } }).registration;
	}
	expect(inspect('node', MCP_ENTRYPOINT)).toBe('configured');
	expect(inspect('node', `${base}/mcp/server.ts`)).toBe('unknown');
	expect(inspect('node', '/other/src/mcp/server.js')).toBe('unknown');
	expect(inspect('lore-mcp')).toBe('unknown');
	expect(inspect('/other/bin/lore-mcp')).toBe('unknown');
});

it('keeps checkout-only commands away from the registry and client configuration', async () => {
	const { home, config } = syntheticRegistry();
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	const invoke = (...args: string[]) => run(args, Readable.from([]), new AbortController().signal);
	const help = await invoke('--help');
	expect(help.stdout).not.toContain('lore tui');
	expect(help.stdout).not.toContain('lore install opencode');
	for (const args of [
		['tui', 'onboard'],
		['install', 'opencode', '--experimental', '--apply'],
		['restore', 'opencode', '--apply'],
	]) {
		const result = await invoke(...args);
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).toContain('npm package');
	}
	expect(readdirSync(home)).toEqual([]);
});
