import type { BindingProblem } from '../projects/verifyBinding.ts';

const ADVICE = {
	missing: 'Registry missing. Run lore init --registry-only first.',
	invalid: 'Invalid registry. Check the schema or restore a known good copy.',
	unsupported: 'Unsupported registry version. Use a compatible Lore version.',
	oversized: 'Registry exceeds 1 MiB. Review its size before retrying.',
	unsafe:
		'Unsafe registry storage. Check ownership, links and permissions (directory 0700, file 0600).',
	location: 'Use an absolute configuration directory outside repositories and documentation trees.',
	locked: 'Registry locked. Retry after the writer exits or follow the registry recovery guide.',
	conflict: 'Registry changed during the operation. Inspect the current state before retrying.',
	io: 'Registry I/O failed. Check storage and permissions, then inspect the registry before retrying.',
	unknown:
		'Unknown project. Check lore project list or register with lore project add ID --config PATH.',
	duplicate:
		'Project ID or policy already registered with different settings. Check lore project list.',
	repository: 'Expected an accessible, existing repository directory.',
	workspace: 'Check the workspace directory, its depth and its checkout boundaries.',
	unlinked:
		'No project linked to this workspace.\n\nList available projects:\n  lore project list\n\nLink from the intended checkout root:\n  lore link ID --repo "$PWD"',
	ambiguous:
		'Conflicting workspace mappings. Review the linked directories with lore project show.',
	restricted: 'This project is registered read-only. Restart without --read-write.',
	mapped:
		'Repository already linked to another project. Check lore status --workspace PATH and lore project show ID before unlinking.',
	linked: 'Project still has linked repositories. Unlink them first or rerun with --unlink.',
	capacity: 'Too many repositories. Check lore project list and review the registry limits.',
	redirected: 'A stored path now resolves elsewhere. Review the project registration.',
	'missing policy': 'Missing policy. Check the registered file and its permissions.',
	'oversized policy': 'Oversized policy. Use a policy no larger than 1 MiB.',
	'invalid policy':
		'Invalid policy. Check the policy JSON, fields and location outside the documentation root.',
	'conflicting root': 'Conflicting root. Check the policy against the registered or asserted root.',
	'unavailable root': 'Unavailable root. Check the documentation directory and permissions.',
} satisfies Record<BindingProblem, string> & Record<string, string>;

export type RegistryProblem = keyof typeof ADVICE;

/** Only fixed recovery messages can cross the CLI boundary. */
export class RegistryError extends Error {
	readonly problem: RegistryProblem;
	constructor(problem: RegistryProblem) {
		super(ADVICE[problem]);
		this.problem = problem;
	}
}

export function registryFailure(error: unknown) {
	return error instanceof RegistryError ? error : new RegistryError('io');
}

export function hasCode(error: unknown, code: string) {
	return error instanceof Error && 'code' in error && error.code === code;
}
