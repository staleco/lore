import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { bindServer } from './startup.ts';
import { listTools } from './toolSchemas.ts';

it('refreshes category choices and uses the selected project’s own limits and numbering', () => {
	const { policyPath, seed } = syntheticProject('Meridian');
	const context = bindServer(['--config', policyPath]);
	const schema = () => listTools(context).find(({ name }) => name === 'list_docs')?.inputSchema;
	expect(schema()?.properties.category).not.toHaveProperty('enum');
	seed('records/001-test.md', '');
	seed('notes.md', '');
	expect(schema()).toMatchObject({
		additionalProperties: false,
		properties: { category: { enum: ['records', 'root'] }, limit: { minimum: 1, maximum: 2 } },
	});
	const preview = listTools(context).find(({ name }) => name === 'next_adr_number');
	expect(preview?.description).toContain('records/');
	expect(preview?.description).toContain('3-digit');
});

it('only advertises mutation consent flags for a writable server', () => {
	const { policyPath } = syntheticProject();
	const flags = ['--config', policyPath];
	const restricted = listTools(bindServer(flags));
	expect(restricted.map(({ name }) => name)).toEqual([
		'describe_docs',
		'list_docs',
		'search_docs',
		'read_doc',
		'next_adr_number',
	]);
	const writable = listTools(bindServer([...flags, '--read-write']));
	expect(writable.slice(-2)).toMatchObject([
		{ name: 'edit_doc', inputSchema: { properties: { replaceAll: { type: 'boolean' } } } },
		{ name: 'write_doc', inputSchema: { properties: { overwrite: { type: 'boolean' } } } },
	]);
});

it('describes flat ADR numbering directly under the decision directory when bucketSize is null', () => {
	const { policy, policyPath } = syntheticProject();
	writeFileSync(
		policyPath,
		JSON.stringify({ ...policy, adr: { directory: 'decisions', digits: 4, bucketSize: null } }),
	);
	const preview = listTools(bindServer(['--config', policyPath])).find(
		({ name }) => name === 'next_adr_number',
	);
	expect(preview?.description).toBe(
		'Preview the next 4-digit ADR number directly under decisions/.',
	);
});
