import { readdirSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { bindServer } from './startup.ts';
import { callTool } from './tools.ts';

it.each(['edit_doc', 'write_doc'])(
	'blocks %s before dispatch, independent of engine checks',
	(name) => {
		const { policyPath } = syntheticProject();
		const context = bindServer(['--config', policyPath]);
		const edit = vi.fn();
		const write = vi.fn();
		const guarded = { ...context, engine: { ...context.engine, edit, write } };
		const result = callTool(guarded, name, {});
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain('read-only');
		expect(edit).not.toHaveBeenCalled();
		expect(write).not.toHaveBeenCalled();
	},
);

it.each([
	{ name: 'write_doc', args: { path: 'x.md', content: 'x', overwrite: 'true' } },
	{ name: 'write_doc', args: { path: 'x.md', content: '\ud800' } },
	{ name: 'write_doc', args: { path: 'x.md', content: 'x', root: 'elsewhere' } },
	{ name: 'edit_doc', args: { path: 'x.md', target: 'x' } },
	{ name: 'search_docs', args: { query: 1 } },
	{ name: 'read_doc', args: { path: 'x.md', startLine: 1.25 } },
	{ name: 'list_docs', args: { limit: 0 } },
	{ name: 'next_adr_number', args: [] },
	{ name: 'describe_docs', args: null },
	{ name: 'toString', args: {} },
])('rejects invalid $name arguments before performing an operation', ({ name, args }) => {
	const { policyPath, docsRoot } = syntheticProject();
	const context = bindServer(['--config', policyPath, '--read-write']);
	const result = callTool(context, name, args);
	expect(result.isError).toBe(true);
	expect(result.content[0].text).toContain('invalid arguments');
	expect(readdirSync(docsRoot)).toEqual([]);
});

it('keeps arbitrary error text, raw requests and causes out of tool failures', () => {
	const { policyPath } = syntheticProject();
	const context = bindServer(['--config', policyPath]);
	const read = () => {
		throw new Error('sensitive state', { cause: new Error('private path') });
	};
	const result = callTool({ ...context, engine: { ...context.engine, read } }, 'read_doc', {
		path: 'confidential.md',
	});
	expect(result.isError).toBe(true);
	expect(JSON.stringify(result)).not.toMatch(/sensitive|private|confidential/);
});
