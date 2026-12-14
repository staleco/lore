import { readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { catalog, initialize, mcpProcess, payload } from '../helpers/mcpProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

const SHARED = 'common.md';
type Server = ReturnType<typeof mcpProcess>;

async function checkDiscovery(server: Server, directory: string, count: number, prefix: string) {
	const tools = await catalog(server);
	expect(tools).toHaveLength(count);
	expect(tools.find(({ name }) => name === 'list_docs')).toMatchObject({
		inputSchema: { properties: { category: { enum: [directory, 'root'] } } },
	});
	expect(payload(await server.call('next_adr_number')).suggestedPathPrefix).toBe(prefix);
}

async function checkAccess(first: Server, second: Server, otherRoot: string) {
	const selector = { adrNumber: '1' };
	expect(payload(await first.call('read_doc', selector)).content).toBe('first decision');
	expect(payload(await second.call('read_doc', selector)).content).toBe('second decision');
	expect(payload(await first.call('search_docs', { query: 'second' })).totalMatchedFiles).toBe(0);
	expect(payload(await second.call('search_docs', { query: 'first' })).totalMatchedFiles).toBe(0);
	const edit = { path: SHARED, target: 'first', replacement: 'updated' };
	expect(payload(await first.call('edit_doc', edit)).replacements).toBe(1);
	expect((await first.call('write_doc', { path: 'other/new.md', content: 'x' })).isError).toBe(
		true,
	);
	const denied = await first.call('read_doc', { path: `other/${SHARED}` });
	expect(denied.isError).toBe(true);
	expect(JSON.stringify(denied)).not.toContain('second sentinel');
	expect((await first.call('read_doc', { path: SHARED, root: otherRoot })).isError).toBe(true);
	expect((await second.call('edit_doc', { ...edit, target: 'second' })).isError).toBe(true);
	expect(payload(await second.call('read_doc', { path: SHARED })).content).toBe('second sentinel');
}

it('keeps simultaneous processes bound to distinct roots, policies and modes', async () => {
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	atlas.seed(SHARED, 'first sentinel');
	atlas.seed('decisions/0001-one.md', 'first decision');
	const otherFile = meridian.seed(SHARED, 'second sentinel');
	meridian.seed('records/001-one.md', 'second decision');
	symlinkSync(meridian.docsRoot, join(atlas.docsRoot, 'other'));
	const first = mcpProcess(['--config', atlas.policyPath, '--read-write']);
	const second = mcpProcess(['--config', meridian.policyPath, '--read-only']);
	const [a, b] = await Promise.all([initialize(first), initialize(second)]);
	expect(a.instructions).toContain('decisions (1)');
	expect(b.instructions).toContain('records (1)');
	expect(JSON.stringify(a)).not.toContain('records');
	expect(JSON.stringify(b)).not.toContain('decisions');
	await checkDiscovery(first, 'decisions', 7, 'decisions/000-025/0002-');
	await checkDiscovery(second, 'records', 5, 'records/001-010/002-');
	expect(payload(await first.call('describe_docs')).limits).toEqual(atlas.policy.limits);
	expect(payload(await second.call('describe_docs')).limits).toEqual(meridian.policy.limits);
	await checkAccess(first, second, meridian.docsRoot);
	expect(readFileSync(otherFile, 'utf8')).toBe('second sentinel');
	expect(readdirSync(meridian.docsRoot).sort()).toEqual([SHARED, 'records']);
	expect(await first.finish()).toEqual({ code: 0, stderr: '' });
	expect(await second.finish()).toEqual({ code: 0, stderr: '' });
});

it('rejects a conflicting asserted root before returning any project frames', async () => {
	const atlas = syntheticProject();
	const meridian = syntheticProject('Meridian');
	const server = mcpProcess(['--config', atlas.policyPath, '--root', meridian.docsRoot]);
	server.send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
	const { code, stderr } = await server.finish();
	expect(code).toBe(1);
	expect(stderr).not.toMatch(/Atlas|Meridian|records|decisions/);
	expect(stderr).not.toContain(atlas.base);
	expect(stderr).not.toContain(meridian.base);
});
