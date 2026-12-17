import type { Policy } from '../policy/types.ts';
import type { InputSchema } from './arguments.ts';
import type { McpContext } from './types.ts';

function definition(
	description: string,
	properties: InputSchema['properties'] = {},
	required?: readonly string[],
) {
	const inputSchema: InputSchema = {
		type: 'object',
		properties,
		additionalProperties: false,
		...(required && { required }),
	};
	return { description, inputSchema };
}

function limit(label: string, fallback: number, maximum: number) {
	return {
		type: 'integer' as const,
		minimum: 1,
		maximum,
		description: `${label} (default ${fallback}, maximum ${maximum}).`,
	};
}

function querySchemas(limits: Policy['limits'], categories: string[]) {
	const filters = {
		category: {
			type: 'string' as const,
			description: 'Top-level category or root for top-level files.',
			...(categories.length && { enum: categories }),
		},
		status: { type: 'string' as const, description: 'Case-insensitive frontmatter status.' },
	};
	return {
		list_docs: definition('List accessible documents and frontmatter metadata.', {
			...filters,
			limit: limit('Documents', limits.defaultListLimit, limits.maxListLimit),
		}),
		search_docs: definition(
			'Search paths, frontmatter and Markdown with line numbers and snippets.',
			{
				query: { type: 'string', minLength: 1, description: 'Case-insensitive literal substring.' },
				...filters,
				limit: limit('Matching files', limits.defaultSearchLimit, limits.maxSearchLimit),
				maxMatchesPerFile: limit(
					'Lines per file',
					limits.defaultMatchesPerFile,
					limits.maxMatchesPerFile,
				),
			},
			['query'],
		),
	};
}

/** Build schemas from validated policy. Dispatch can validate without walking the project tree. */
export function toolSchemas(policy: Policy, categories: string[] = []) {
	const { adr } = policy;
	const path = {
		type: 'string' as const,
		description: `Relative POSIX document path (${policy.allowedExtensions.join(', ')}).`,
	};
	return {
		describe_docs: definition(
			'Describe live categories, counts, access, limits, ADR rules and conventions.',
		),
		...querySchemas(policy.limits, categories),
		read_doc: definition('Read by either relative path or ADR number, optionally slicing lines.', {
			path,
			adrNumber: {
				type: 'string',
				description: `Decision number under ${adr.directory}/, up to ${adr.digits} digits.`,
			},
			startLine: {
				type: 'integer',
				minimum: 1,
				description: 'First line, one-based and inclusive.',
			},
			endLine: { type: 'integer', minimum: 1, description: 'Last line, one-based and inclusive.' },
		}),
		next_adr_number: definition(
			adr.bucketSize === null
				? `Preview the next ${adr.digits}-digit ADR number directly under ${adr.directory}/.`
				: `Preview the next ${adr.digits}-digit ADR number under ${adr.directory}/ and its ${adr.bucketSize}-record bucket.`,
		),
		...mutationSchemas(path),
	};
}

function mutationSchemas(path: { type: 'string'; description: string }) {
	return {
		edit_doc: definition(
			'Replace exact text in an existing document.',
			{
				path,
				target: { type: 'string', minLength: 1, description: 'Exact text to replace.' },
				replacement: { type: 'string', description: 'Literal replacement, including empty text.' },
				replaceAll: { type: 'boolean', description: 'Explicitly replace all matches.' },
			},
			['path', 'target', 'replacement'],
		),
		write_doc: definition(
			'Create a document or explicitly overwrite an existing file.',
			{
				path,
				content: { type: 'string', description: 'Full UTF-8 document content.' },
				overwrite: { type: 'boolean', description: 'Must be true to replace an existing file.' },
			},
			['path', 'content'],
		),
	};
}

export type ToolName = keyof ReturnType<typeof toolSchemas>;

/** Keep advertisement and direct-call access checks in sync. */
export function isMutation(name: string) {
	return name === 'edit_doc' || name === 'write_doc';
}

/** Refresh category choices on each list request, including after an in-session write. */
export function listTools(context: McpContext) {
	const categories = context.categories().map(({ name }) => name);
	return Object.entries(toolSchemas(context.policy, categories))
		.filter(([name]) => !context.readOnly || !isMutation(name))
		.map(([name, value]) => ({ name, ...value }));
}
