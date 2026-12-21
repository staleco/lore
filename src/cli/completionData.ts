import { SKILL_NAMES } from '../skills/catalog.ts';
import { PROGRESS_STATUSES } from '../skills/progressTypes.ts';
import { SKILL_TEMPLATE_FORMATS } from '../skills/templates.ts';

export const COMPLETION_SHELLS = ['zsh', 'bash', 'fish'] as const;

export type CompletionShell = (typeof COMPLETION_SHELLS)[number];

export const TOP_COMMANDS = [
	'version',
	'init',
	'edit',
	'discovery',
	'discover',
	'project',
	'link',
	'unlink',
	'search',
	'read',
	'list',
	'adr',
	'docs',
	'policy',
	'skill',
	'tui',
	'install',
	'restore',
	'status',
	'doctor',
	'completion',
	'help',
] as const;

export const TOP_OPTIONS = ['--version', '--help'] as const;
export const PLATFORMS = [
	'opencode',
	'codex',
	'claude-code',
	'antigravity',
	'cursor',
	'vscode',
] as const;
export const DISCOVERY_MODES = ['explicit', 'assisted'] as const;
export const PROJECT_SUBS = ['add', 'list', 'show', 'remove'] as const;
export const ADR_SUBS = ['list', 'read', 'next', 'template'] as const;
export const POLICY_SUBS = ['template', 'check'] as const;
export const SKILL_SUBS = ['list', 'show', 'template', 'progress'] as const;
export const PROGRESS_SUBS = ['show', 'record', 'remove', 'clear'] as const;

export const TOP_LIST = [...TOP_COMMANDS, ...TOP_OPTIONS].join(' ');
export const PLATFORMS_LIST = PLATFORMS.join(' ');
export const DISCOVERY_LIST = DISCOVERY_MODES.join(' ');
export const SKILLS_LIST = SKILL_NAMES.join(' ');
export const FORMATS_LIST = SKILL_TEMPLATE_FORMATS.join(' ');
export const STATUSES_LIST = PROGRESS_STATUSES.join(' ');
export const SHELLS_LIST = COMPLETION_SHELLS.join(' ');
