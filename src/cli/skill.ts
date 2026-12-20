import { createDocumentEngine } from '../core/documentEngine.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { RegistryError, registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import { isSkillName, SKILL_LIST, SKILL_NAMES, SKILLS, type SkillName } from '../skills/catalog.ts';
import { readProjectProgress } from '../skills/progressStorage.ts';
import { ProgressError, type ProgressEntry } from '../skills/progressTypes.ts';
import {
	MAX_FOCUS_LENGTH,
	type ProjectDescription,
	renderSkill,
	renderSkillList,
} from '../skills/render.ts';
import {
	isSkillTemplateFormat,
	renderSkillTemplate,
	SKILL_TEMPLATE_FORMATS,
	type SkillTemplateFormat,
} from '../skills/templates.ts';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import { formatJson, type Output } from './output.ts';
import { projectId } from './registryArguments.ts';
import {
	runSkillProgress,
	skillProgressArguments,
	type SkillProgressCommand,
} from './skillProgress.ts';

const SHOW_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
	focus: { type: 'string' },
	json: { type: 'boolean' },
} as const;

const TEMPLATE_OPTIONS = {
	format: { type: 'string' },
	workspace: { type: 'string' },
	project: { type: 'string' },
	json: { type: 'boolean' },
} as const;

export type SkillCommand =
	| { readonly action: 'list'; readonly json?: true }
	| {
			readonly action: 'show';
			readonly skill: SkillName;
			readonly workspace?: string;
			readonly project?: string;
			readonly focus?: string;
			readonly json?: true;
	  }
	| {
			readonly action: 'template';
			readonly skill: SkillName;
			readonly format: SkillTemplateFormat;
			readonly workspace?: string;
			readonly project?: string;
			readonly json?: true;
	  }
	| { readonly action: 'progress'; readonly command: SkillProgressCommand };

export interface SkillRunOptions {
	readonly directory?: string;
}

function parseFocusFlag(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		throw new UsageError('Supply non-empty text for --focus.');
	}
	if (raw.length > MAX_FOCUS_LENGTH) {
		throw new UsageError(`--focus must be at most ${MAX_FOCUS_LENGTH} characters.`);
	}
	return trimmed;
}

function parseSkillName(raw: string | undefined): SkillName {
	if (!raw || raw.startsWith('-')) {
		throw new UsageError(`Supply a skill name (${SKILL_NAMES.join(', ')}).`);
	}
	if (!isSkillName(raw)) {
		throw new UsageError(`Unknown skill "${raw}". Choose ${SKILL_NAMES.join(', ')}.`);
	}
	return raw;
}

function parseOptionalSelector(values: { workspace?: string; project?: string }): {
	readonly workspace?: string;
	readonly project?: string;
} {
	if (values.workspace !== undefined && values.project !== undefined) {
		throw new UsageError('Choose at most one of --workspace and --project.');
	}
	const workspace = values.workspace !== undefined ? workspacePath(values.workspace) : undefined;
	const project = values.project !== undefined ? projectId(values.project) : undefined;
	return {
		...(workspace !== undefined && { workspace }),
		...(project !== undefined && { project }),
	};
}

/** Validate `lore skill` subcommands and optional read-only selector before any I/O. */
export function skillArguments(args: string[]): SkillCommand {
	const [subcommand, ...rest] = args;
	if (subcommand === 'list') {
		const { json } = flags(rest, { json: { type: 'boolean' } });
		return { action: 'list', ...(json && { json: true }) };
	}
	if (subcommand === 'show') {
		const [rawName, ...flagArgs] = rest;
		const skill = parseSkillName(rawName);
		const values = flags(flagArgs, SHOW_OPTIONS);
		const focus = values.focus !== undefined ? parseFocusFlag(values.focus) : undefined;
		return {
			action: 'show',
			skill,
			...parseOptionalSelector(values),
			...(focus !== undefined && { focus }),
			...(values.json && { json: true }),
		};
	}
	if (subcommand === 'template') {
		const [rawName, ...flagArgs] = rest;
		const skill = parseSkillName(rawName);
		const values = flags(flagArgs, TEMPLATE_OPTIONS);
		const rawFormat = values.format ?? 'agent-skill';
		if (!isSkillTemplateFormat(rawFormat)) {
			throw new UsageError(
				`Unknown --format "${rawFormat}". Choose ${SKILL_TEMPLATE_FORMATS.join(', ')}.`,
			);
		}
		return {
			action: 'template',
			skill,
			format: rawFormat,
			...parseOptionalSelector(values),
			...(values.json && { json: true }),
		};
	}
	if (subcommand === 'progress') {
		return { action: 'progress', command: skillProgressArguments(rest) };
	}
	throw new UsageError(
		'Use lore skill list, lore skill show NAME, lore skill template NAME or lore skill progress ...',
	);
}

function bindReadOnlySession(
	selector: { readonly workspace?: string; readonly project?: string },
	directory: string,
) {
	if (selector.workspace !== undefined) {
		const bound = resolveProject(directory, selector.workspace).bind(true);
		return { session: bound.session, projectId: bound.project.id };
	}
	if (selector.project !== undefined) {
		const project = findProject(readRegistry(directory), selector.project);
		return {
			session: bindRegisteredProject(directory, project, true).session,
			projectId: project.id,
		};
	}
	return undefined;
}

function loadBoundContext(
	skillName: SkillName,
	selector: { readonly workspace?: string; readonly project?: string },
	directory: string,
): { readonly description?: ProjectDescription; readonly progress?: readonly ProgressEntry[] } {
	if (selector.workspace === undefined && selector.project === undefined) {
		return {};
	}
	const bound = bindReadOnlySession(selector, directory);
	if (!bound) return {};
	const description = createDocumentEngine(bound.session).describe();
	const progress =
		skillName === 'learn' ? readProjectProgress(directory, bound.projectId)?.entries : undefined;
	return {
		description,
		...(progress !== undefined && { progress }),
	};
}

/** Execute `lore skill` read-only (or opt-in local progress management for `skill progress`). */
export function runSkill(command: SkillCommand, options: SkillRunOptions = {}): Output {
	if (command.action === 'list') {
		const stdout = command.json
			? formatJson({ skills: SKILL_LIST.map(({ name, summary }) => ({ name, summary })) })
			: renderSkillList(SKILL_LIST);
		return { code: 0, stdout, stderr: '' };
	}
	if (command.action === 'progress') {
		return runSkillProgress(command.command, options.directory ?? registryDirectory());
	}

	const skill = SKILLS[command.skill];
	const directory = options.directory ?? registryDirectory();

	try {
		const { description, progress } = loadBoundContext(skill.name, command, directory);
		if (command.action === 'template') {
			const rendered = renderSkillTemplate(skill, command.format, description, progress);
			const stdout = command.json ? formatJson(rendered) : rendered.content;
			return { code: 0, stdout, stderr: '' };
		}
		const prompt = renderSkill(skill, description, command.focus, progress);
		const stdout = command.json
			? formatJson({
					name: skill.name,
					summary: skill.summary,
					focus: command.focus ?? null,
					prompt,
				})
			: prompt;
		return { code: 0, stdout, stderr: '' };
	} catch (error) {
		if (error instanceof ProgressError) {
			return { code: 1, stdout: '', stderr: `${error.message}\n` };
		}
		if (error instanceof RegistryError) {
			return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
		}
		return {
			code: 1,
			stdout: '',
			stderr: 'Could not bind the requested project read-only. Check lore status.\n',
		};
	}
}
