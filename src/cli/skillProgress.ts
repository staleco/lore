import { resolveProject } from '../projects/resolveProject.ts';
import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { RegistryError, registryFailure } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import {
	clearProjectProgress,
	inspectProjectProgress,
	readProjectProgress,
	recordProgressTopic,
	removeProgressTopic,
} from '../skills/progressStorage.ts';
import {
	isProgressStatus,
	normalizeNotes,
	normalizeTopic,
	PROGRESS_STATUSES,
	ProgressError,
	type ProgressStatus,
} from '../skills/progressTypes.ts';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import { formatJson, type Output } from './output.ts';
import { projectId } from './registryArguments.ts';

const SELECTOR_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
} as const;

const SHOW_OPTIONS = {
	...SELECTOR_OPTIONS,
	json: { type: 'boolean' },
} as const;

const RECORD_OPTIONS = {
	...SELECTOR_OPTIONS,
	status: { type: 'string' },
	notes: { type: 'string' },
} as const;

const CLEAR_OPTIONS = {
	...SELECTOR_OPTIONS,
	apply: { type: 'boolean' },
} as const;

type ProjectSelector = { readonly workspace?: string; readonly project?: string };

export type SkillProgressCommand =
	| ({ readonly action: 'show'; readonly json?: true } & ProjectSelector)
	| ({
			readonly action: 'record';
			readonly topic: string;
			readonly status: ProgressStatus;
			readonly notes?: string;
	  } & ProjectSelector)
	| ({ readonly action: 'remove'; readonly topic: string } & ProjectSelector)
	| ({ readonly action: 'clear'; readonly apply: boolean } & ProjectSelector);

function parseSelector(values: { workspace?: string; project?: string }): ProjectSelector {
	if ((values.workspace === undefined) === (values.project === undefined)) {
		throw new UsageError('Choose exactly one of --workspace and --project.');
	}
	return values.workspace !== undefined
		? { workspace: workspacePath(values.workspace) }
		: { project: projectId(values.project) };
}

function parseTopicArg(raw: string | undefined): string {
	if (!raw || raw.startsWith('-')) {
		throw new UsageError('Supply a non-empty learning topic.');
	}
	try {
		return normalizeTopic(raw);
	} catch (error) {
		throw new UsageError(error instanceof Error ? error.message : 'Invalid learning topic.');
	}
}

function parseNotesFlag(raw: string): string {
	try {
		return normalizeNotes(raw);
	} catch (error) {
		throw new UsageError(error instanceof Error ? error.message : 'Invalid learning notes.');
	}
}

/** Validate `lore skill progress` subcommands before reading or touching storage. */
export function skillProgressArguments(args: string[]): SkillProgressCommand {
	const [subcommand, ...rest] = args;
	if (subcommand === 'show') {
		const values = flags(rest, SHOW_OPTIONS);
		return {
			action: 'show',
			...parseSelector(values),
			...(values.json && { json: true }),
		};
	}
	if (subcommand === 'record') {
		const [rawTopic, ...flagArgs] = rest;
		const topic = parseTopicArg(rawTopic);
		const values = flags(flagArgs, RECORD_OPTIONS);
		const selector = parseSelector(values);
		const rawStatus = values.status ?? 'in-progress';
		if (!isProgressStatus(rawStatus)) {
			throw new UsageError(
				`Invalid --status "${rawStatus}". Choose ${PROGRESS_STATUSES.join(', ')}.`,
			);
		}
		const notes = values.notes !== undefined ? parseNotesFlag(values.notes) : undefined;
		return {
			action: 'record',
			topic,
			status: rawStatus,
			...(notes !== undefined && { notes }),
			...selector,
		};
	}
	if (subcommand === 'remove') {
		const [rawTopic, ...flagArgs] = rest;
		const topic = parseTopicArg(rawTopic);
		return { action: 'remove', topic, ...parseSelector(flags(flagArgs, SELECTOR_OPTIONS)) };
	}
	if (subcommand === 'clear') {
		const values = flags(rest, CLEAR_OPTIONS);
		return { action: 'clear', apply: values.apply ?? false, ...parseSelector(values) };
	}
	throw new UsageError(
		'Use lore skill progress show, record TOPIC, remove TOPIC or clear [--apply].',
	);
}

function bindTargetProjectId(selector: ProjectSelector, directory: string): string {
	if (selector.workspace !== undefined) {
		return resolveProject(directory, selector.workspace).bind(true).project.id;
	}
	const id = selector.project;
	if (id === undefined) throw new UsageError('Choose exactly one of --workspace and --project.');
	const project = findProject(readRegistry(directory), id);
	bindRegisteredProject(directory, project, true);
	return project.id;
}

function formatError(error: unknown): Output {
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

function runClear(
	command: Extract<SkillProgressCommand, { action: 'clear' }>,
	directory: string,
): Output {
	let targetId: string;
	if (command.workspace !== undefined) {
		targetId = bindTargetProjectId(command, directory);
	} else {
		const id = command.project as string;
		try {
			targetId = bindTargetProjectId(command, directory);
		} catch (error) {
			if (
				error instanceof RegistryError &&
				(error.problem === 'unknown' || error.problem === 'missing')
			) {
				const state = inspectProjectProgress(directory, id);
				if (state.state === 'absent') throw error;
				targetId = id;
			} else {
				throw error;
			}
		}
	}

	const state = inspectProjectProgress(directory, targetId);
	if (state.state === 'absent') {
		return { code: 0, stdout: `No saved learning progress for ${targetId}.\n`, stderr: '' };
	}
	if (!command.apply) {
		if (state.state === 'unreadable') {
			return {
				code: 0,
				stdout: `Preview: remove unreadable saved learning progress for ${targetId}. Use --apply to confirm.\n`,
				stderr: '',
			};
		}
		const count = state.progress.entries.length;
		const noun = count === 1 ? 'topic' : 'topics';
		return {
			code: 0,
			stdout: `Preview: remove saved learning progress for ${targetId} (${count} ${noun}). Use --apply to confirm.\n`,
			stderr: '',
		};
	}
	clearProjectProgress(directory, targetId);
	return { code: 0, stdout: `Cleared saved learning progress for ${targetId}.\n`, stderr: '' };
}

/** Execute `lore skill progress` with verified project confinement and opt-in writes. */
export function runSkillProgress(
	command: SkillProgressCommand,
	directory = registryDirectory(),
	now?: () => string,
): Output {
	try {
		if (command.action === 'clear') {
			return runClear(command, directory);
		}
		const targetId = bindTargetProjectId(command, directory);
		if (command.action === 'show') {
			const progress = readProjectProgress(directory, targetId);
			if (command.json) {
				return {
					code: 0,
					stdout: formatJson({ projectId: targetId, entries: progress?.entries ?? [] }),
					stderr: '',
				};
			}
			if (!progress || progress.entries.length === 0) {
				return { code: 0, stdout: `No saved learning progress for ${targetId}.\n`, stderr: '' };
			}
			const lines = [
				`Learning progress for ${targetId} (local, developer-owned):`,
				...progress.entries.map((entry) => {
					const date = entry.updatedAt.slice(0, 10);
					const notes = entry.notes ? ` — ${entry.notes}` : '';
					return `- ${entry.topic} [${entry.status}] (${date})${notes}`;
				}),
			];
			return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
		}
		if (command.action === 'record') {
			const result = recordProgressTopic(
				directory,
				targetId,
				{
					topic: command.topic,
					status: command.status,
					...(command.notes !== undefined && { notes: command.notes }),
				},
				now,
			);
			const verb = result.action === 'created' ? 'Recorded' : 'Updated';
			return {
				code: 0,
				stdout: `${verb} learning progress for ${targetId}: ${result.entry.topic} (${result.entry.status}).\n`,
				stderr: '',
			};
		}
		const removed = removeProgressTopic(directory, targetId, command.topic);
		if (!removed.removed) {
			return {
				code: 1,
				stdout: '',
				stderr: `Topic "${command.topic}" was not found in learning progress for ${targetId}.\n`,
			};
		}
		const detail =
			removed.remaining === 0
				? 'no saved topics remain; progress file removed'
				: `${removed.remaining} remaining`;
		return {
			code: 0,
			stdout: `Removed topic "${command.topic}" from ${targetId} (${detail}).\n`,
			stderr: '',
		};
	} catch (error) {
		return formatError(error);
	}
}
