import { isRecord } from './arguments.ts';
import { failure } from './errors.ts';
import { initialize } from './initialize.ts';
import { getPrompt, listPrompts, validPromptListParams } from './prompts.ts';
import { listTools } from './toolSchemas.ts';
import { callTool } from './tools.ts';
import { JSON_RPC, type McpContext, type RequestId, type Response } from './types.ts';

function isId(value: unknown): value is RequestId {
	return (
		value === null ||
		typeof value === 'string' ||
		(typeof value === 'number' && Number.isFinite(value))
	);
}

function dispatch(context: McpContext, id: RequestId, method: string, params: unknown): Response {
	if (!isRecord(params)) return failure('params', id);
	const success = (result: unknown): Response => ({ jsonrpc: JSON_RPC, id, result });
	switch (method) {
		case 'initialize':
			if (params.protocolVersion !== undefined && typeof params.protocolVersion !== 'string') {
				return failure('params', id);
			}
			return success(initialize(context, params.protocolVersion));
		case 'ping':
			return success({});
		case 'tools/list':
			return success({ tools: listTools(context) });
		case 'tools/call':
			if (typeof params.name !== 'string' || !params.name.trim()) return failure('params', id);
			return success(callTool(context, params.name, params.arguments));
		case 'prompts/list':
			if (!validPromptListParams(params)) return failure('params', id);
			return success({ prompts: listPrompts() });
		case 'prompts/get': {
			const prompt = getPrompt(context, params);
			return prompt ? success(prompt) : failure('params', id);
		}
		default:
			return failure('method', id);
	}
}

/** Handle a single decoded frame. Notifications have no response and never trigger a write. */
export function handleMessage(context: McpContext, message: unknown): Response | null {
	if (!isRecord(message) || message.jsonrpc !== JSON_RPC || typeof message.method !== 'string') {
		return failure('request');
	}
	const { id, method, params = {} } = message;
	if (id === undefined) return null;
	if (!isId(id)) return failure('request');
	try {
		return dispatch(context, id, method, params);
	} catch {
		return failure('internal', id);
	}
}
