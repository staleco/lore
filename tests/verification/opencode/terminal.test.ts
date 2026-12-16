import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { pluginBytes } from '../../../src/clients/opencode/artifact.ts';
import { openCodePlugin } from '../../../src/clients/opencode/plugin.ts';
import { createDocumentEngine } from '../../../src/core/documentEngine.ts';
import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { matchesBinding } from '../../../src/projects/bindingAssertion.ts';
import { resolveProject } from '../../../src/projects/resolveProject.ts';
import { onlyServer, openCodeContext } from '../../helpers/openCodeContext.ts';
import * as fixtures from './fixtures.ts';
import { terminal } from './terminal.ts';

const OPT_IN = '--prepare-plugin';

function stream() {
	return Object.assign(new PassThrough(), { isTTY: true });
}

function start() {
	const input = stream();
	const output = stream();
	const prepare = vi.spyOn(fixtures, 'terminalFixture');
	const controller = new AbortController();
	const outcome = terminal([OPT_IN], { input, output }, controller.signal);
	const tree = prepare.mock.calls[0]?.[0];
	if (!tree) throw new Error('Trial failed before preparation.');
	const { root } = tree;
	onTestFinished(() => {
		controller.abort();
		// Only this test owns the changes deliberately made after handoff.
		rmSync(root, { recursive: true, force: true });
	});
	const config = join(root, 'home', '.config');
	const workspace = join(root, 'workspace');
	const loader = join(root, '.opencode', 'plugins', 'lore.ts');
	const instructions = String(output.read());
	return { input, controller, root, config, workspace, loader, instructions, outcome };
}

it('hands off an empty workspace with the generated ancestor plugin and cleans up on confirmation', async () => {
	const { root, workspace, config, loader, instructions, input, outcome } = start();
	expect(readdirSync(workspace)).toEqual([]);
	expect(readFileSync(loader)).toEqual(pluginBytes(config));
	expect(instructions).toContain(
		`opencode --standalone "\${TMPDIR:-/tmp}/${basename(root)}/workspace"`,
	);
	expect(instructions).not.toContain(root);
	expect(instructions).not.toContain('SQLite');
	input.write('done\n');
	expect(await outcome).toBe('removed');
	expect(existsSync(root)).toBe(false);
});

it('binds the read-only launch to the workspace and finds the answer only in the full decision', async () => {
	const { config, workspace, input, outcome } = start();
	const plugin = openCodePlugin({ config, node: process.execPath, server: MCP_ENTRYPOINT });
	const host = openCodeContext(workspace);
	const dispose = await plugin.setup(host.context);
	try {
		const { launch } = onlyServer(host.servers);
		expect(launch.command.slice(2, -1)).toEqual([
			'--workspace',
			workspace,
			'--read-only',
			'--expect-binding',
		]);
		const binding = resolveProject(
			join(launch.environment.XDG_CONFIG_HOME, 'lore'),
			workspace,
		).bind();
		expect(binding.project.readOnly).toBe(true);
		expect(matchesBinding(binding, launch.command[6])).toBe(true);
		const engine = createDocumentEngine(binding.session);
		const search = engine.search({ query: 'architecture' });
		expect(search.totalMatchedFiles).toBe(1);
		expect(JSON.stringify(search)).not.toContain('SQLite');
		const path = search.results[0]?.path;
		expect(path).toBe('decisions/0001-example.md');
		if (!path) throw new Error('Missing architecture decision.');
		expect(engine.read({ path }).content).toContain('Use SQLite for offline search');
	} finally {
		await dispose?.();
	}
	input.write('done\n');
	expect(await outcome).toBe('removed');
});

it('rejects implicit publication, target overrides and redirected output before setup', async () => {
	const prepare = vi.spyOn(fixtures, 'terminalFixture');
	const io = { input: stream(), output: stream() };
	const { signal } = new AbortController();
	for (const args of [[], ['--synthetic'], [OPT_IN, '/example']]) {
		expect(await terminal(args, io, signal)).toBe('refused');
	}
	io.output.isTTY = false;
	expect(await terminal([OPT_IN], io, signal)).toBe('refused');
	expect(prepare).not.toHaveBeenCalled();
	expect(io.output.read()).toBeNull();
});

it('leaves an existing Lore registration alone and retains the loader on interruption', async () => {
	const { workspace, config, controller, outcome, loader } = start();
	const host = openCodeContext(workspace, { disabled: true });
	const plugin = openCodePlugin({ config, node: process.execPath, server: MCP_ENTRYPOINT });
	const dispose = await plugin.setup(host.context);
	expect(host.servers.size).toBe(0);
	await dispose?.();
	controller.abort();
	expect(await outcome).toBe('retained');
	expect(readFileSync(loader)).toEqual(pluginBytes(config));
});

it('does not remove a modified loader or its registry even with confirmation', async () => {
	const { loader, config, input, outcome } = start();
	writeFileSync(loader, 'other writer');
	input.write('done\n');
	expect(await outcome).toBe('retained');
	expect(readFileSync(loader, 'utf8')).toBe('other writer');
	expect(existsSync(join(config, 'lore', 'projects.json'))).toBe(true);
});
