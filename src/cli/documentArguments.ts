import { isVisibleName } from '../filesystem/paths.ts';
import { validWorkspace } from '../projects/workspace.ts';
import { flags, UsageError } from './options.ts';
import { projectId } from './registryArguments.ts';

const SELECTOR_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
} as const;

export type DocumentSelector =
	| { readonly workspace: string; readonly project?: never }
	| { readonly project: string; readonly workspace?: never };

export type DocumentCommand = DocumentSelector &
	(
		| { readonly action: 'search'; readonly query: string }
		| { readonly action: 'read'; readonly path: string }
		| {
				readonly action: 'list';
				readonly category?: string;
				readonly status?: string;
				readonly limit?: number;
		  }
		| { readonly action: 'adr-list'; readonly status?: string; readonly limit?: number }
		| { readonly action: 'adr-read'; readonly adrNumber: string }
		| { readonly action: 'adr-next' }
	);

export function workspacePath(path?: string) {
	if (!path || !validWorkspace(path))
		throw new UsageError('Supply an absolute --workspace directory without .. or .git components.');
	return path;
}

function selector(values: { workspace?: string; project?: string }): DocumentSelector {
	if (values.workspace !== undefined && values.project !== undefined)
		throw new UsageError('Choose either --workspace or --project, not both.');
	if (values.workspace !== undefined) return { workspace: workspacePath(values.workspace) };
	if (values.project !== undefined) return { project: projectId(values.project) };
	throw new UsageError('Supply either --workspace PATH or --project ID.');
}

function nonblank(value: string | undefined, name: string): string | undefined {
	if (value === undefined) return undefined;
	const trimmed = value.trim();
	if (!trimmed || trimmed.includes('\0'))
		throw new UsageError(`Provide a nonempty --${name} value.`);
	return trimmed;
}

function positiveInteger(value: string | undefined, name: string): number | undefined {
	if (value === undefined) return undefined;
	if (!/^[1-9]\d*$/.test(value)) throw new UsageError(`Use a positive integer for --${name}.`);
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed)) throw new UsageError(`Use a positive integer for --${name}.`);
	return parsed;
}

function listArguments(args: string[]): DocumentCommand {
	const values = flags(args, {
		...SELECTOR_OPTIONS,
		category: { type: 'string' },
		status: { type: 'string' },
		limit: { type: 'string' },
	});
	const category = nonblank(values.category, 'category');
	const status = nonblank(values.status, 'status');
	const limit = positiveInteger(values.limit, 'limit');
	return {
		action: 'list',
		...selector(values),
		...(category !== undefined && { category }),
		...(status !== undefined && { status }),
		...(limit !== undefined && { limit }),
	};
}

function adrArguments(args: string[]): DocumentCommand {
	const [subcommand, ...rest] = args;
	if (subcommand === 'list') {
		const values = flags(rest, {
			...SELECTOR_OPTIONS,
			status: { type: 'string' },
			limit: { type: 'string' },
		});
		const status = nonblank(values.status, 'status');
		const limit = positiveInteger(values.limit, 'limit');
		return {
			action: 'adr-list',
			...selector(values),
			...(status !== undefined && { status }),
			...(limit !== undefined && { limit }),
		};
	}
	if (subcommand === 'read') {
		const [number, ...options] = rest;
		if (!number || !/^\d+$/.test(number))
			throw new UsageError('Supply a numeric ADR number before --workspace or --project.');
		return {
			action: 'adr-read',
			...selector(flags(options, SELECTOR_OPTIONS)),
			adrNumber: number,
		};
	}
	if (subcommand === 'next') {
		return { action: 'adr-next', ...selector(flags(rest, SELECTOR_OPTIONS)) };
	}
	throw new UsageError('Expected adr list, read or next. Check the arguments.');
}

/** Validate document and ADR commands before resolving any workspace or registered project. */
export function documentArguments(
	action: 'search' | 'read' | 'list' | 'adr',
	args: string[],
): DocumentCommand {
	if (action === 'list') return listArguments(args);
	if (action === 'adr') return adrArguments(args);
	const [value, ...options] = args;
	if (!value?.trim() || value.startsWith('-'))
		throw new UsageError('Supply a search query or document path before --workspace or --project.');
	const target = selector(flags(options, SELECTOR_OPTIONS));
	if (action === 'search') return { action, ...target, query: value };
	if (!value.split('/').every(isVisibleName))
		throw new UsageError('Use a document path relative to the documentation root.');
	return { action, ...target, path: value };
}
