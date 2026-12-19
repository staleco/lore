import { isSkillName, SKILL_LIST, SKILLS } from '../skills/catalog.ts';
import { renderSkill } from '../skills/render.ts';
import { isRecord } from './arguments.ts';
import type { McpContext } from './types.ts';

const MAX_FOCUS_CHARS = 200;

export interface McpPromptDefinition {
	readonly name: string;
	readonly description: string;
	readonly arguments: readonly [
		{
			readonly name: 'focus';
			readonly description: string;
			readonly required: false;
		},
	];
}

export interface McpPromptResult {
	readonly description: string;
	readonly messages: readonly [
		{
			readonly role: 'user';
			readonly content: { readonly type: 'text'; readonly text: string };
		},
	];
}

/** Validate params for `prompts/list` (reject unexpected fields or unsupported cursors). */
export function validPromptListParams(params: Record<string, unknown>): boolean {
	return Object.keys(params).length === 0;
}

/** List Lore's built-in read-only developer enablement prompts without reading document bodies. */
export function listPrompts(): readonly McpPromptDefinition[] {
	return SKILL_LIST.map((skill) => ({
		name: skill.name,
		description: skill.summary,
		arguments: [
			{
				name: 'focus',
				description: skill.focusDescription,
				required: false,
			},
		],
	}));
}

function parseFocusArgument(
	rawArgs: unknown,
): { readonly ok: true; readonly focus?: string } | { readonly ok: false } {
	if (rawArgs === undefined) return { ok: true };
	if (!isRecord(rawArgs)) return { ok: false };
	for (const key of Object.keys(rawArgs)) {
		if (key !== 'focus') return { ok: false };
	}
	const { focus } = rawArgs;
	if (focus === undefined) return { ok: true };
	if (typeof focus !== 'string' || focus.length > MAX_FOCUS_CHARS) return { ok: false };
	const trimmed = focus.trim();
	return trimmed.length > 0 ? { ok: true, focus: trimmed } : { ok: true };
}

/**
 * Resolve one read-only prompt bound to the session's verified project metadata.
 * Returns undefined on invalid prompt names or invalid arguments so protocol.ts emits -32602.
 */
export function getPrompt(
	context: McpContext,
	params: Record<string, unknown>,
): McpPromptResult | undefined {
	for (const key of Object.keys(params)) {
		if (key !== 'name' && key !== 'arguments') return undefined;
	}
	const { name } = params;
	if (typeof name !== 'string' || !isSkillName(name)) return undefined;
	const parsed = parseFocusArgument(params.arguments);
	if (!parsed.ok) return undefined;

	const skill = SKILLS[name];
	const description = context.engine.describe();
	return {
		description: skill.summary,
		messages: [
			{
				role: 'user',
				content: {
					type: 'text',
					text: renderSkill(skill, description, parsed.focus),
				},
			},
		],
	};
}
