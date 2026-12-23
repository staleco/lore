import { isSkillName } from '../skills/catalog.ts';
import { clientLabel, measurement, record } from '../telemetry/events.ts';
import { isRecord } from './arguments.ts';
import { failure } from './errors.ts';
import { initialize } from './initialize.ts';
import { getPrompt, listPrompts, validPromptListParams } from './prompts.ts';
import { isMutation, listTools } from './toolSchemas.ts';
import { callTool } from './tools.ts';
import { JSON_RPC, type McpContext, READ_TOOLS, type RequestId, type Response } from './types.ts';

function isId(value: unknown): value is RequestId {
	return (
		value === null ||
		typeof value === 'string' ||
		(typeof value === 'number' && Number.isFinite(value))
	);
}

function invokeTool(context: McpContext, name: string, args: unknown) {
	if (!context.capture) return callTool(context, name, args);
	const start = performance.now();
	const result = callTool(context, name, args);
	const tool = isMutation(name) ? name : READ_TOOLS.find((known) => known === name);
	if (tool) {
		record(context.capture, {
			event: 'lore_mcp_tool_called',
			interface: 'mcp',
			tool,
			...measurement(start, result.isError === true),
		});
	}
	if (result.isError) {
		record(context.capture, { event: 'lore_operation_failed', interface: 'mcp', category: 'tool' });
	}
	return result;
}

function dispatch(context: McpContext, id: RequestId, method: string, params: unknown): Response {
	if (!isRecord(params)) return failure('params', id);
	const success = (result: unknown): Response => ({ jsonrpc: JSON_RPC, id, result });
	switch (method) {
		case 'initialize': {
			if (params.protocolVersion !== undefined && typeof params.protocolVersion !== 'string') {
				return failure('params', id);
			}
			const result = initialize(context, params.protocolVersion);
			record(context.capture, {
				event: 'lore_mcp_session_started',
				interface: 'mcp',
				client: clientLabel(isRecord(params.clientInfo) ? params.clientInfo.name : undefined),
			});
			return success(result);
		}
		case 'ping':
			return success({});
		case 'tools/list':
			return success({ tools: listTools(context) });
		case 'tools/call':
			if (typeof params.name !== 'string' || !params.name.trim()) return failure('params', id);
			return success(invokeTool(context, params.name, params.arguments));
		case 'prompts/list':
			if (!validPromptListParams(params)) return failure('params', id);
			return success({ prompts: listPrompts() });
		case 'prompts/get': {
			const prompt = getPrompt(context, params);
			if (!prompt || typeof params.name !== 'string' || !isSkillName(params.name)) {
				record(context.capture, {
					event: 'lore_operation_failed',
					interface: 'mcp',
					category: 'prompt',
				});
				return failure('params', id);
			}
			record(context.capture, { event: 'lore_skill_used', interface: 'mcp', skill: params.name });
			return success(prompt);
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
		record(context.capture, {
			event: 'lore_operation_failed',
			interface: 'mcp',
			category: 'internal',
		});
		return failure('internal', id);
	}
}
