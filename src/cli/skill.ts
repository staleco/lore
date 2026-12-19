import { createDocumentEngine } from '../core/documentEngine.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { RegistryError, registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import { isSkillName, SKILL_LIST, SKILL_NAMES, SKILLS, type SkillName } from '../skills/catalog.ts';
import { MAX_FOCUS_LENGTH, renderSkill, renderSkillList } from '../skills/render.ts';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import type { Output } from './output.ts';
import { projectId } from './registryArguments.ts';

const SHOW_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
	focus: { type: 'string' },
} as const;

export type SkillCommand =
	| { readonly action: 'list' }
	| {
			readonly action: 'show';
			readonly skill: SkillName;
			readonly workspace?: string;
			readonly project?: string;
			readonly focus?: string;
	  };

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

/** Validate `lore skill` subcommands and optional read-only selector before any I/O. */
export function skillArguments(args: string[]): SkillCommand {
	const [subcommand, ...rest] = args;
	if (subcommand === 'list') {
		if (rest.length > 0) throw new UsageError('lore skill list takes no arguments.');
		return { action: 'list' };
	}
	if (subcommand === 'show') {
		const [rawName, ...flagArgs] = rest;
		if (!rawName || rawName.startsWith('-')) {
			throw new UsageError(`Supply a skill name (${SKILL_NAMES.join(', ')}).`);
		}
		if (!isSkillName(rawName)) {
			throw new UsageError(`Unknown skill "${rawName}". Choose ${SKILL_NAMES.join(', ')}.`);
		}
		const values = flags(flagArgs, SHOW_OPTIONS);
		if (values.workspace !== undefined && values.project !== undefined) {
			throw new UsageError('Choose at most one of --workspace and --project.');
		}
		const workspace = values.workspace !== undefined ? workspacePath(values.workspace) : undefined;
		const project = values.project !== undefined ? projectId(values.project) : undefined;
		const focus = values.focus !== undefined ? parseFocusFlag(values.focus) : undefined;
		return {
			action: 'show',
			skill: rawName,
			...(workspace !== undefined && { workspace }),
			...(project !== undefined && { project }),
			...(focus !== undefined && { focus }),
		};
	}
	throw new UsageError('Use lore skill list or lore skill show NAME.');
}

function bindReadOnlySession(
	command: Extract<SkillCommand, { action: 'show' }>,
	directory: string,
) {
	if (command.workspace !== undefined) {
		return resolveProject(directory, command.workspace).bind(true).session;
	}
	if (command.project !== undefined) {
		const project = findProject(readRegistry(directory), command.project);
		return bindRegisteredProject(directory, project, true).session;
	}
	return undefined;
}

/** Execute `lore skill` read-only without mutating registries, checkouts or client files. */
export function runSkill(command: SkillCommand, options: SkillRunOptions = {}): Output {
	if (command.action === 'list') {
		return { code: 0, stdout: renderSkillList(SKILL_LIST), stderr: '' };
	}

	const skill = SKILLS[command.skill];
	if (command.workspace === undefined && command.project === undefined) {
		return { code: 0, stdout: renderSkill(skill, undefined, command.focus), stderr: '' };
	}

	const directory = options.directory ?? registryDirectory();
	try {
		const session = bindReadOnlySession(command, directory);
		if (!session) {
			return { code: 0, stdout: renderSkill(skill, undefined, command.focus), stderr: '' };
		}
		const description = createDocumentEngine(session).describe();
		return { code: 0, stdout: renderSkill(skill, description, command.focus), stderr: '' };
	} catch (error) {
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
