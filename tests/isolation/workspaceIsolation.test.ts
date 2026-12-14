import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { linkRepository, unlinkRepository } from '../../src/registry/repositories.ts';
import { catalog, initialize, payload, workspaceProcess } from '../helpers/mcpProcess.ts';
import { syntheticWorkspace } from '../helpers/syntheticWorkspace.ts';

it('pins independent worktree sessions across relinking and rejects request-driven switches', async () => {
	const { home, directory, atlas, meridian, app, nested, tree } = syntheticWorkspace();
	const path = 'common.md';
	const first = atlas.seed(path, 'first sentinel');
	const second = meridian.seed(path, 'second sentinel');
	atlas.seed('decisions/0001-start.md', 'first decision');
	meridian.seed('records/001-start.md', 'second decision');
	const writable = workspaceProcess(home, nested, '--read-write');
	const restricted = workspaceProcess(home, tree);
	const [a, b] = await Promise.all([initialize(writable), initialize(restricted)]);
	expect(a.instructions).toContain('decisions (1)');
	expect(a.instructions).not.toContain('records');
	expect(b.instructions).toContain('records (1)');
	expect(b.instructions).not.toContain('decisions');
	unlinkRepository(directory, app);
	linkRepository(directory, 'meridian', app);
	expect(await catalog(writable)).toHaveLength(7);
	expect(await catalog(restricted)).toHaveLength(5);
	expect((await writable.call('read_doc', { path, workspace: tree })).isError).toBe(true);
	expect(payload(await writable.call('read_doc', { path })).content).toBe('first sentinel');
	expect(payload(await restricted.call('read_doc', { path })).content).toBe('second sentinel');
	const change = { path, target: 'first', replacement: 'updated' };
	expect(payload(await writable.call('edit_doc', change)).replacements).toBe(1);
	expect((await restricted.call('edit_doc', { ...change, target: 'second' })).isError).toBe(true);
	expect((await restricted.call('write_doc', { path: 'new.md', content: 'x' })).isError).toBe(true);
	expect(readFileSync(first, 'utf8')).toBe('updated sentinel');
	expect(readFileSync(second, 'utf8')).toBe('second sentinel');
	expect(readdirSync(meridian.docsRoot).sort()).toEqual([path, 'records']);
	expect(await writable.finish()).toEqual({ code: 0, stderr: '' });
	expect(await restricted.finish()).toEqual({ code: 0, stderr: '' });
	const restarted = workspaceProcess(home, nested);
	expect((await initialize(restarted)).instructions).toContain('records (1)');
	expect(await restarted.finish()).toEqual({ code: 0, stderr: '' });
}, 15_000);

it('emits no frames or project details on missing, ambiguous, restricted or stale bindings', async () => {
	const { home, file, directory, nested, tree, app, atlas, meridian } = syntheticWorkspace();
	const page = atlas.seed('common.md', 'private sentinel');
	const other = meridian.seed('common.md', 'unrelated');
	const inner = join(app, 'inner');
	mkdirSync(join(inner, '.git'), { recursive: true });
	linkRepository(directory, 'meridian', nested);
	const before = readFileSync(file);
	for (const path of [inner, nested, tree, join(home, 'missing'), app]) {
		// Keep the outer project usable until the final case so a fallback would emit frames.
		if (path === app)
			writeFileSync(
				atlas.policyPath,
				JSON.stringify({ ...atlas.policy, docsRoot: meridian.docsRoot }),
			);
		const server = workspaceProcess(home, path, ...(path === tree ? ['--read-write'] : []));
		server.send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
		const result = await server.finish();
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('Cannot bind workspace');
		expect(result.stderr).not.toMatch(
			/atlas|meridian|lore-home-|lore-project-|records|decisions|sentinel/i,
		);
	}
	expect(readFileSync(file)).toEqual(before);
	expect(readFileSync(page, 'utf8')).toBe('private sentinel');
	expect(readFileSync(other, 'utf8')).toBe('unrelated');
}, 20_000);
