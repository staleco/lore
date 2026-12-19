import { isAbsolute } from 'node:path';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import { projectId } from './registryArguments.ts';

const BROWSE_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
	config: { type: 'string' },
	root: { type: 'string' },
	debug: { type: 'boolean' },
} as const;

const ONBOARD_OPTIONS = {
	debug: { type: 'boolean' },
	workspace: { type: 'string' },
} as const;

export type TuiBrowseCommand =
	| {
			readonly mode: 'browse';
			readonly debug: boolean;
			readonly workspace: string;
			readonly project?: never;
			readonly config?: never;
			readonly root?: never;
	  }
	| {
			readonly mode: 'browse';
			readonly debug: boolean;
			readonly project: string;
			readonly workspace?: never;
			readonly config?: never;
			readonly root?: never;
	  }
	| {
			readonly mode: 'browse';
			readonly debug: boolean;
			readonly config: string;
			readonly root?: string;
			readonly workspace?: never;
			readonly project?: never;
	  };

export interface TuiOnboardCommand {
	readonly mode: 'onboard';
	readonly debug: boolean;
	readonly workspace?: string;
}

export type TuiCommand = TuiBrowseCommand | TuiOnboardCommand;

function absoluteOption(value: string, name: '--config' | '--root'): string {
	if (!isAbsolute(value) || value.includes('\0')) {
		throw new UsageError(`Use an absolute path for ${name}.`);
	}
	return value;
}

/** Validate `lore tui` options before any registry lookup or binary launch. */
export function tuiArguments(args: string[]): TuiCommand {
	if (args[0] === 'onboard') {
		const values = flags(args.slice(1), ONBOARD_OPTIONS);
		const workspace = values.workspace !== undefined ? workspacePath(values.workspace) : undefined;
		return {
			mode: 'onboard',
			debug: Boolean(values.debug),
			...(workspace !== undefined && { workspace }),
		};
	}
	const values = flags(args, BROWSE_OPTIONS);
	const debug = Boolean(values.debug);
	const count = [values.workspace, values.project, values.config].filter(
		(value) => value !== undefined,
	).length;
	if (count === 0) {
		throw new UsageError('Supply onboard, or --workspace PATH, --project ID or --config PATH.');
	}
	if (count > 1) {
		throw new UsageError('Choose only one of --workspace, --project and --config.');
	}
	if (values.root !== undefined && values.config === undefined) {
		throw new UsageError('--root requires --config.');
	}
	if (values.workspace !== undefined) {
		return { mode: 'browse', debug, workspace: workspacePath(values.workspace) };
	}
	if (values.project !== undefined) {
		return { mode: 'browse', debug, project: projectId(values.project) };
	}
	const config = absoluteOption(values.config ?? '', '--config');
	const root = values.root !== undefined ? absoluteOption(values.root, '--root') : undefined;
	return { mode: 'browse', debug, config, ...(root !== undefined && { root }) };
}
