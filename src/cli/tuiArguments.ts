import { isAbsolute } from 'node:path';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import { projectId } from './registryArguments.ts';

const TUI_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
	config: { type: 'string' },
	root: { type: 'string' },
} as const;

export type TuiCommand =
	| {
			readonly workspace: string;
			readonly project?: never;
			readonly config?: never;
			readonly root?: never;
	  }
	| {
			readonly project: string;
			readonly workspace?: never;
			readonly config?: never;
			readonly root?: never;
	  }
	| {
			readonly config: string;
			readonly root?: string;
			readonly workspace?: never;
			readonly project?: never;
	  };

function absoluteOption(value: string, name: '--config' | '--root'): string {
	if (!isAbsolute(value) || value.includes('\0')) {
		throw new UsageError(`Use an absolute path for ${name}.`);
	}
	return value;
}

/** Validate `lore tui` selector options before any registry lookup or binary launch. */
export function tuiArguments(args: string[]): TuiCommand {
	const values = flags(args, TUI_OPTIONS);
	const count = [values.workspace, values.project, values.config].filter(
		(value) => value !== undefined,
	).length;
	if (count === 0) {
		throw new UsageError('Supply --workspace PATH, --project ID or --config PATH.');
	}
	if (count > 1) {
		throw new UsageError('Choose only one of --workspace, --project and --config.');
	}
	if (values.root !== undefined && values.config === undefined) {
		throw new UsageError('--root requires --config.');
	}
	if (values.workspace !== undefined) return { workspace: workspacePath(values.workspace) };
	if (values.project !== undefined) return { project: projectId(values.project) };
	const config = absoluteOption(values.config ?? '', '--config');
	const root = values.root !== undefined ? absoluteOption(values.root, '--root') : undefined;
	return { config, ...(root !== undefined && { root }) };
}
