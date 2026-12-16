import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { registration } from '../../../src/clients/codex/registration.ts';
import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { bindServer } from '../../../src/mcp/startup.ts';
import { linkRepository, unlinkRepository } from '../../../src/registry/repositories.ts';
import { codexRegistration } from '../../helpers/syntheticClient.ts';
import { syntheticWorkspace } from '../../helpers/syntheticWorkspace.ts';
import { previewLaunch } from './launch.ts';

function request(workspace: string) {
	return { host: 'local', settings: {}, argv: ['exec', '--cd', workspace] };
}

/** Check the proposed registration as data, then bind Lore in process with only the fixture base. */
function session(config: string, workspace: string) {
	const plan = previewLaunch(config, request(workspace));
	if (plan.outcome !== 'preview') throw new Error('Expected a synthetic launch proposal.');
	expect(plan.argv).toEqual(['exec', '--cd', workspace]);
	const server = plan.override['mcp_servers.lore'];
	expect(server).toEqual({
		command: process.execPath,
		args: [MCP_ENTRYPOINT, '--workspace', workspace, '--read-only'],
		env: { XDG_CONFIG_HOME: config },
	});
	const entry = { name: 'lore', enabled: true, transport: { type: 'stdio', ...server } };
	expect(registration(entry, 'lore', { workspace: plan.argv[2] })).toEqual({
		registration: 'configured',
		binding: 'same arguments',
		mode: 'read-only',
	});
	vi.stubEnv('XDG_CONFIG_HOME', server.env.XDG_CONFIG_HOME);
	try {
		return bindServer(server.args.slice(1));
	} finally {
		vi.unstubAllEnvs();
	}
}

it('keeps two local bindings read-only and independent across a registry change', () => {
	const { config, directory, file, app, nested, tree, atlas, meridian } = syntheticWorkspace();
	const path = 'common.md';
	atlas.seed(path, 'first');
	meridian.seed(path, 'second');
	const before = readFileSync(file);
	const first = session(config, nested);
	const second = session(config, tree);
	expect(first.readOnly).toBe(true);
	expect(second.readOnly).toBe(true);
	expect(first.engine.read({ path }).content).toBe('first');
	expect(second.engine.read({ path }).content).toBe('second');
	expect(readFileSync(file)).toEqual(before);

	unlinkRepository(directory, app);
	expect(previewLaunch(config, request(nested))).toEqual({ outcome: 'inactive' });
	linkRepository(directory, 'meridian', app);
	expect(session(config, nested).engine.read({ path }).content).toBe('second');
	expect(first.engine.read({ path }).content).toBe('first');
	expect(second.engine.read({ path }).content).toBe('second');
});

it('requires a separate link at a nested checkout and preserves the explicit directory', () => {
	const { config, directory, nested, meridian } = syntheticWorkspace();
	mkdirSync(join(nested, '.git'));
	const folder = join(nested, 'source files "quoted"');
	mkdirSync(folder);
	expect(previewLaunch(config, request(folder))).toEqual({ outcome: 'inactive' });
	linkRepository(directory, 'meridian', nested);
	meridian.seed('common.md', 'inner');
	expect(session(config, folder).engine.read({ path: 'common.md' }).content).toBe('inner');
});

it('withholds the launch for unlinked, missing, ambiguous and invalidated workspaces', () => {
	const { config, home, directory, file, app, nested, atlas } = syntheticWorkspace();
	const other = join(home, 'unlinked');
	mkdirSync(join(other, 'docs'), { recursive: true });
	linkRepository(directory, 'meridian', nested);
	const before = readFileSync(file);
	for (const path of [other, join(app, 'missing'), nested]) {
		expect(previewLaunch(config, request(path))).toEqual({ outcome: 'inactive' });
	}
	writeFileSync(atlas.policyPath, 'invalid');
	expect(previewLaunch(config, request(app))).toEqual({ outcome: 'inactive' });
	expect(readFileSync(file)).toEqual(before);
	expect(readdirSync(other)).toEqual(['docs']);
});

it('refuses missing, relative and unsafe selectors without a directory fallback', () => {
	const { config, app } = syntheticWorkspace();
	for (const path of ['', 'relative', `${app}/src/..`, join(app, '.git'), `${app}\0`]) {
		expect(previewLaunch(config, request(path))).toEqual({ outcome: 'refused' });
	}
	for (const base of ['', 'relative', `${config}/..`]) {
		expect(previewLaunch(base, request(app))).toEqual({ outcome: 'refused' });
	}
});

it('refuses alternate execution modes, extra roots and competing overrides', () => {
	const { config, app, tree } = syntheticWorkspace();
	const local = request(app);
	for (const argv of [
		['exec'],
		['exec', 'resume', '--cd', app],
		[...local.argv, '--worktree'],
		[...local.argv, '--cd', tree],
		[...local.argv, '--add-dir', tree],
		[...local.argv, '--config', 'mcp_servers.lore.enabled=false'],
	]) {
		expect(previewLaunch(config, { ...local, argv })).toEqual({ outcome: 'refused' });
	}
});

it('never merges or echoes existing settings or treats an export as an empty baseline', () => {
	const { config, app, tree } = syntheticWorkspace();
	const local = request(app);
	const existing = codexRegistration('--workspace', tree, '--read-write');
	for (const input of [
		{ ...local, host: 'remote' },
		{ ...local, host: 'unknown' },
		{ ...local, cwd: tree },
		{ ...local, settings: { mcp_servers: { lore: existing.transport } } },
		{ ...local, settings: { mcp_servers: { lore: { enabled: false } } } },
		{ ...local, settings: { mcp_servers: { lore: { env: existing.transport.env } } } },
		{ ...local, settings: existing },
		{ ...local, settings: null },
		{ host: 'local', argv: local.argv },
	]) {
		expect(previewLaunch(config, input)).toEqual({ outcome: 'refused' });
	}
});
