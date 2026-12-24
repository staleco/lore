import { SKILL_NAMES } from '../skills/catalog.ts';
import { PROGRESS_STATUSES } from '../skills/progressTypes.ts';
import { SKILL_TEMPLATE_FORMATS } from '../skills/templates.ts';
import { HELP_PATHS, subcommands } from './help.ts';
import { COMPLETION_SHELLS, DISCOVERY_MODES } from './helpTopics.ts';

export { COMPLETION_SHELLS, DISCOVERY_MODES };

export type CompletionShell = (typeof COMPLETION_SHELLS)[number];

export const TOP_COMMANDS = subcommands();

export const TOP_OPTIONS = ['--version', '--help'] as const;
export const PLATFORMS = [
	'opencode',
	'codex',
	'claude-code',
	'antigravity',
	'cursor',
	'vscode',
] as const;
export const PROJECT_SUBS = subcommands('project');
export const ADR_SUBS = subcommands('adr');
export const POLICY_SUBS = subcommands('policy');
export const TELEMETRY_SUBS = subcommands('telemetry').join(' ');
export const SKILL_SUBS = subcommands('skill');
export const PROGRESS_SUBS = subcommands('skill progress');

export const HELP_GROUPS = ['', ...HELP_PATHS]
	.map((path) => ({ prefix: `help ${path}`.trimEnd(), choices: subcommands(path).join(' ') }))
	.filter(({ choices }) => choices);

/** Only command paths, not operands or other flags, may precede --help. */
export const HELP_PATTERN = HELP_PATHS.map((path) => `'${path}'`).join('|');

export function helpCases(shell: 'bash' | 'zsh'): string {
	return HELP_GROUPS.map(({ prefix, choices }) => {
		const suggestions = prefix === 'help' ? `${choices} --help` : choices;
		const complete =
			shell === 'bash'
				? `COMPREPLY=( $(compgen -W "${suggestions}" -- "$cur") )`
				: `compadd -- ${suggestions}`;
		return `    '${prefix}') ${complete}; return ;;`;
	}).join('\n');
}

export const TOP_LIST = [...TOP_COMMANDS, ...TOP_OPTIONS].join(' ');
export const PLATFORMS_LIST = PLATFORMS.join(' ');
export const DISCOVERY_LIST = DISCOVERY_MODES.join(' ');
export const SKILLS_LIST = SKILL_NAMES.join(' ');
export const FORMATS_LIST = SKILL_TEMPLATE_FORMATS.join(' ');
export const STATUSES_LIST = PROGRESS_STATUSES.join(' ');
export const SHELLS_LIST = COMPLETION_SHELLS.join(' ');
