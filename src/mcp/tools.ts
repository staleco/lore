import type { EditOptions } from '../core/documents/edit.ts';
import type { Filters, ReadOptions, SearchOptions } from '../core/documents/types.ts';
import type { WriteOptions } from '../core/documents/write.ts';
import { SERVER_INFO } from '../version.ts';
import { accepts } from './arguments.ts';
import { documentError } from './errors.ts';
import { isMutation, toolSchemas, type ToolName } from './toolSchemas.ts';
import type { McpContext, ToolResult } from './types.ts';

type Call =
	| { name: 'describe_docs' | 'next_adr_number'; args: unknown }
	| { name: 'list_docs'; args: Filters }
	| { name: 'search_docs'; args: SearchOptions }
	| { name: 'read_doc'; args: ReadOptions }
	| { name: 'edit_doc'; args: EditOptions }
	| { name: 'write_doc'; args: WriteOptions };

function validCall(context: McpContext, call: { name: string; args: unknown }): call is Call {
	const schemas = toolSchemas(context.policy);
	if (!Object.hasOwn(schemas, call.name)) return false;
	const { inputSchema } = schemas[call.name as ToolName];
	return accepts(inputSchema, call.args);
}

function dispatch({ engine }: McpContext, call: Call) {
	switch (call.name) {
		case 'describe_docs':
			return {
				serverName: SERVER_INFO.name,
				serverVersion: SERVER_INFO.version,
				...engine.describe(),
			};
		case 'list_docs':
			return engine.list(call.args);
		case 'search_docs':
			return engine.search(call.args);
		case 'read_doc':
			return engine.read(call.args);
		case 'next_adr_number':
			return engine.nextAdrNumber();
		case 'edit_doc':
			return engine.edit(call.args);
		case 'write_doc':
			return engine.write(call.args);
	}
}

function denied(text: string): ToolResult {
	return { isError: true, content: [{ type: 'text', text }] };
}

/** Authorize before validation or I/O. Only successful calls carry serialized domain data. */
export function callTool(context: McpContext, name: string, args: unknown = {}): ToolResult {
	if (context.readOnly && isMutation(name)) return denied('Tool disabled in read-only mode.');
	const call = { name, args };
	if (!validCall(context, call))
		return denied('Unknown tool or invalid arguments. Check tools/list.');
	try {
		const text = JSON.stringify(dispatch(context, call), null, 2);
		return { content: [{ type: 'text', text }] };
	} catch (error) {
		return denied(documentError(error));
	}
}
