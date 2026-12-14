import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { catalog, initialize, mcpProcess, object, payload } from '../helpers/mcpProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';

const READ_TOOLS = ['describe_docs', 'list_docs', 'search_docs', 'read_doc', 'next_adr_number'];
const WRITE_TOOLS = ['edit_doc', 'write_doc'];
const DECISION = 'decisions/000-025/0025-format.md';
const HEADER = `---
number: '0025'
title: Format
status: accepted
permissions:
  - review
navigation:
  next: draft.md
---`;
const SUMMARY = {
	path: DECISION,
	category: 'decisions',
	frontmatter: {
		number: '0025',
		title: 'Format',
		status: 'accepted',
		permissions: ['review'],
		navigation: { next: 'draft.md' },
	},
};
const PATH = 'notes/draft.md';
const WRITE = { path: PATH, content: 'Draft\nDraft' };
const EDIT = { path: PATH, target: 'Draft', replacement: 'Final' };

type Server = ReturnType<typeof mcpProcess>;

function project() {
	const data = syntheticProject();
	data.seed(DECISION, `${HEADER}\nCache rules\nNext line`);
	data.seed(PATH, 'Draft');
	data.seed('notes/details.md', 'Cache one\nCache two\nCache three');
	data.seed('notes/extra.md', 'Cache four');
	data.seed('private/ignored.md', 'Cache rules');
	return data;
}

// Omit explanatory prose only. Required fields, types, choices and limits must match.
function schemaContract(tool: Record<string, unknown>) {
	const schema = object(tool.inputSchema);
	const properties = Object.entries(object(schema.properties)).map(([name, raw]) => {
		const field = { ...object(raw) };
		delete field.description;
		return [name, field] as const;
	});
	return { name: tool.name, ...schema, properties: Object.fromEntries(properties) };
}

async function readCases(server: Server) {
	const list = payload(
		await server.call('list_docs', { category: 'decisions', status: 'ACCEPTED' }),
	);
	const search = payload(await server.call('search_docs', { query: 'cache' }));
	const read = payload(
		await server.call('read_doc', { adrNumber: '25', startLine: 10, endLine: 20 }),
	);
	const next = payload(await server.call('next_adr_number'));
	expect(list).toEqual({ totalMatched: 1, returned: 1, docs: [SUMMARY] });
	expect(search).toEqual({
		query: 'cache',
		totalMatchedFiles: 3,
		results: [{ ...SUMMARY, matches: [{ lineNumber: 10, line: 'Cache rules' }] }],
	});
	expect(read).toEqual({
		...SUMMARY,
		content: 'Cache rules\nNext line',
		totalLines: 11,
		startLine: 10,
		endLine: 11,
	});
	expect(next).toEqual({
		highestNumber: '0025',
		nextNumber: '0026',
		bucketDirectory: 'decisions/026-050',
		suggestedPathPrefix: 'decisions/026-050/0026-',
	});
	return { list, search, read, next };
}

async function limitCases(server: Server) {
	const page = payload(await server.call('list_docs'));
	const capped = payload(await server.call('list_docs', { limit: 99 }));
	const matches = payload(
		await server.call('search_docs', {
			query: 'CACHE',
			limit: 99,
			maxMatchesPerFile: 99,
		}),
	);
	const metadata = payload(await server.call('search_docs', { query: 'accepted' }));
	expect(page).toMatchObject({ totalMatched: 4, returned: 2 });
	expect(page.docs).toHaveLength(2);
	expect(capped).toMatchObject({ totalMatched: 4, returned: 3 });
	expect(capped.docs).toHaveLength(3);
	expect(matches).toMatchObject({
		totalMatchedFiles: 3,
		results: [
			SUMMARY,
			{ path: 'notes/details.md', matches: [{ lineNumber: 1 }, { lineNumber: 2 }] },
		],
	});
	expect(metadata.results).toMatchObject([{ ...SUMMARY, matches: [{ lineNumber: 4 }] }]);
	return { page, capped, matches, metadata };
}

async function expectDenial(server: Server, name: string, args: object) {
	const result = await server.call(name, args);
	expect(result.isError).toBe(true);
	expect(result.content).toMatchObject([{ type: 'text' }]);
}

async function mutationCases(server: Server, readOnly: boolean, docsRoot: string) {
	const file = join(docsRoot, PATH);
	await expectDenial(server, 'write_doc', WRITE);
	expect(readFileSync(file, 'utf8')).toBe('Draft');
	const create = { path: 'new/item.md', content: 'π' };
	if (readOnly) {
		await expectDenial(server, 'edit_doc', EDIT);
		await expectDenial(server, 'write_doc', { ...WRITE, overwrite: true });
		await expectDenial(server, 'write_doc', create);
		expect(existsSync(join(docsRoot, 'new'))).toBe(false);
		return;
	}
	await expectDenial(server, 'edit_doc', { ...EDIT, target: 'missing' });
	const created = payload(await server.call('write_doc', create));
	expect(created).toEqual({ path: 'new/item.md', created: true, bytesWritten: 2 });
	expect(readFileSync(join(docsRoot, create.path), 'utf8')).toBe(create.content);
	const overwritten = payload(await server.call('write_doc', { ...WRITE, overwrite: true }));
	expect(overwritten).toEqual({ path: PATH, created: false, bytesWritten: 11 });
	await expectDenial(server, 'edit_doc', EDIT);
	expect(readFileSync(file, 'utf8')).toBe(WRITE.content);
	const edited = payload(await server.call('edit_doc', { ...EDIT, replaceAll: true }));
	expect(edited).toEqual({ path: PATH, replacements: 2 });
	return { created, overwritten, edited };
}

async function exercise(readOnly: boolean, reference?: string) {
	const { policyPath, docsRoot } = project();
	const args = ['--config', policyPath];
	if (readOnly) args.push('--read-only');
	else if (!reference) args.push('--read-write');
	const server = mcpProcess(args, reference);
	const init = await initialize(server);
	const identity = object(init.serverInfo);
	expect(init.instructions).toContain(readOnly ? 'read-only' : 'read-write');
	const tools = await catalog(server);
	expect(tools.map(({ name }) => name)).toEqual(
		readOnly ? READ_TOOLS : [...READ_TOOLS, ...WRITE_TOOLS],
	);
	const description = payload(await server.call('describe_docs'));
	expect(description.serverName).toBe(identity.name);
	expect(description.serverVersion).toBe(identity.version);
	expect(description.readOnly).toBe(readOnly);
	delete description.serverName;
	delete description.serverVersion;
	const reads = await readCases(server);
	expect(description).toMatchObject({ totalDocs: 4, adr: { next: reads.next } });
	const limits = await limitCases(server);
	await expectDenial(server, 'read_doc', { path: 'private/ignored.md' });
	await expectDenial(server, 'read_doc', { path: '../outside.md' });
	await expectDenial(server, 'read_doc', { path: PATH, adrNumber: '25' });
	const writes = await mutationCases(server, readOnly, docsRoot);
	expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	const final = readFileSync(join(docsRoot, PATH), 'utf8');
	expect(final).toBe(readOnly ? 'Draft' : 'Final\nFinal');
	return { schemas: tools.map(schemaContract), description, reads, limits, writes, final };
}

it.each([true, false])(
	'preserves the document tool contract with readOnly=%s',
	async (readOnly) => {
		const actual = await exercise(readOnly);
		const reference = process.env.LORE_REFERENCE_SERVER;
		if (reference) expect(actual).toEqual(await exercise(readOnly, reference));
	},
);
