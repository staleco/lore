import { MAX_NOTES_LENGTH } from '../skills/progressTypes.ts';
import { MAX_FOCUS_LENGTH } from '../skills/render.ts';

export const JSON_OUTPUT = { '--json': 'Print unstyled JSON.' };
export const WORKSPACE = { '--workspace PATH': 'Absolute path to a checkout directory.' };
export const PROJECT = { ...WORKSPACE, '--project ID': 'Select a project by its registry ID.' };
export const DOCUMENT = { ...PROJECT, ...JSON_OUTPUT };
export const CONFIG = {
	'--config PATH': 'Absolute path to the project policy.',
	'--root PATH': 'Assert the absolute documentation root (requires --config).',
};
export const REPO = { '--repo PATH': 'Absolute checkout path. Repeat to link multiple checkouts.' };
export const PROJECT_ADD = {
	...CONFIG,
	...REPO,
	'--read-write': 'Allow write access in the registry (default: read-only).',
};
export const DISCOVER = {
	...WORKSPACE,
	'--prompt': 'Ask for confirmation in a terminal before updating the registry.',
	'--id ID': 'Suggest an ID for a new project.',
};
export const FILTERS = {
	'--status VALUE': 'Filter by frontmatter status.',
	'--limit N': 'Show at most N results (positive integer).',
	...DOCUMENT,
};
export const LIST = { '--category NAME': 'Filter by category.', ...FILTERS };
export const ADR_TEMPLATE = {
	'--slug SLUG': 'Override the filename slug derived from the title.',
	'--status VALUE': 'Set the initial status (default: proposed).',
	...DOCUMENT,
};
export const DOCS_CHECK = {
	...PROJECT,
	...CONFIG,
	'--errors-only': 'Hide warning rows but retain totals.',
	...JSON_OUTPUT,
};
export const POLICY_TEMPLATE = {
	'--docs-root PATH': 'Documentation directory relative to the policy (default: ./docs).',
	'--flat': 'Keep decisions in a single directory (default).',
	'--bucket-size N': 'Group decision numbers into buckets of N.',
	...JSON_OUTPUT,
};
export const POLICY_CHECK = { ...CONFIG, ...JSON_OUTPUT };
export const SKILL_SHOW = {
	'--focus TEXT': `Requested focus (up to ${MAX_FOCUS_LENGTH} characters).`,
	...DOCUMENT,
};
export const SKILL_TEMPLATE = {
	'--format FORMAT': 'Template format (default: agent-skill).',
	...DOCUMENT,
};
export const RECORD = {
	'--status STATUS': 'Learning status (default: in-progress).',
	'--notes TEXT': `Single-line notes (up to ${MAX_NOTES_LENGTH} characters).`,
	...PROJECT,
};
export const CLEAR = {
	'--apply': 'Delete the owned progress file, even if unreadable.',
	...WORKSPACE,
	'--project ID': 'Select by ID, including a previously removed project.',
};
const DEBUG = { '--debug': 'Print sanitized lifecycle logs to stderr.' };
export const TUI = { ...DEBUG, ...PROJECT, ...CONFIG };
export const ONBOARD = {
	'--workspace PATH': 'Prefill from an absolute checkout path (requires assisted discovery).',
	...DEBUG,
};
export const INSTALL = {
	'--experimental': 'Opt into experimental support.',
	'--apply': 'Install for this account (requires --experimental).',
};
