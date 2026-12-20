import type { SkillDefinition, SkillName } from './catalog.ts';
import type { ProgressEntry } from './progressTypes.ts';
import { type ProjectDescription, renderLearningProgress, renderProjectContext } from './render.ts';

export const SKILL_TEMPLATE_FORMATS = ['agent-skill', 'slash-command', 'vscode-prompt'] as const;

export type SkillTemplateFormat = (typeof SKILL_TEMPLATE_FORMATS)[number];

export interface RenderedSkillTemplate {
	readonly name: SkillName;
	readonly format: SkillTemplateFormat;
	readonly suggestedFileName: string;
	readonly content: string;
}

const ARGUMENT_HINTS: Readonly<Record<SkillName, string>> = {
	onboard: '[area or role]',
	learn: '[topic or task]',
	review: '[staged | against main | decisions | architecture]',
};

/** Return whether raw text names a supported portable skill template format. */
export function isSkillTemplateFormat(value: string): value is SkillTemplateFormat {
	return (SKILL_TEMPLATE_FORMATS as readonly string[]).includes(value);
}

function yamlQuoted(text: string): string {
	return JSON.stringify(text);
}

function appendOptionalContext(
	sections: string[],
	skill: SkillDefinition,
	context?: ProjectDescription,
	progress?: readonly ProgressEntry[],
): void {
	if (context) {
		sections.push(renderProjectContext(context));
	}
	if (skill.name === 'learn' && progress && progress.length > 0) {
		sections.push(renderLearningProgress(progress));
	}
}

/** Render a read-only, copy-ready skill template in a portable client format without touching disk. */
export function renderSkillTemplate(
	skill: SkillDefinition,
	format: SkillTemplateFormat,
	context?: ProjectDescription,
	progress?: readonly ProgressEntry[],
): RenderedSkillTemplate {
	if (format === 'agent-skill') {
		const frontmatter = [
			'---',
			`name: lore-${skill.name}`,
			`description: ${yamlQuoted(skill.summary)}`,
			'---',
		].join('\n');
		const sections = [frontmatter, skill.body];
		appendOptionalContext(sections, skill, context, progress);
		return {
			name: skill.name,
			format,
			suggestedFileName: `lore-${skill.name}/SKILL.md`,
			content: `${sections.join('\n\n')}\n`,
		};
	}

	if (format === 'slash-command') {
		const frontmatter = [
			'---',
			`description: ${yamlQuoted(skill.summary)}`,
			`argument-hint: ${yamlQuoted(ARGUMENT_HINTS[skill.name])}`,
			'---',
		].join('\n');
		const sections = [frontmatter, skill.body, '## Requested focus\n\n$ARGUMENTS'];
		appendOptionalContext(sections, skill, context, progress);
		return {
			name: skill.name,
			format,
			suggestedFileName: `${skill.name}.md`,
			content: `${sections.join('\n\n')}\n`,
		};
	}

	const frontmatter = [
		'---',
		`description: ${yamlQuoted(skill.summary)}`,
		'agent: ask',
		'---',
	].join('\n');
	const placeholder = `\${input:focus:${skill.focusDescription}}`;
	const sections = [frontmatter, skill.body, `## Requested focus\n\n${placeholder}`];
	appendOptionalContext(sections, skill, context, progress);
	return {
		name: skill.name,
		format,
		suggestedFileName: `lore-${skill.name}.prompt.md`,
		content: `${sections.join('\n\n')}\n`,
	};
}
