import { SKILL_NAMES } from '../skills/catalog.ts';
import { MAX_TOPIC_LENGTH, PROGRESS_STATUSES } from '../skills/progressTypes.ts';
import { SKILL_TEMPLATE_FORMATS } from '../skills/templates.ts';
import * as options from './helpOptions.ts';

export const COMPLETION_SHELLS = ['zsh', 'bash', 'fish'] as const;
export const DISCOVERY_MODES = ['explicit', 'assisted'] as const;

type Descriptions = Readonly<Record<string, string>>;

export interface HelpTopic {
	readonly name: string;
	readonly summary: string;
	/** Arguments after the command path. Omit for groups with no standalone invocation. */
	readonly usage?: string;
	readonly args?: Descriptions;
	readonly options?: Descriptions;
	readonly example: string;
	readonly related?: readonly string[];
}

const SELECTOR = '--workspace PATH | --project ID';
const DOCUMENT = `(${SELECTOR}) [--json]`;
const POLICY = '--config PATH [--root PATH]';
const TARGET = `(${SELECTOR} | ${POLICY})`;
const SKILL = `(${SKILL_NAMES.join(' | ')})`;
const ID = { ID: 'Project ID: 1–64 lowercase letters, digits or internal hyphens.' };
const TOPIC = { TOPIC: `Learning topic, 1–${MAX_TOPIC_LENGTH} printable characters.` };

/** Shared command paths, usage and examples for global help, topic help and completions. */
export const HELP_TOPICS: readonly HelpTopic[] = [
	{
		name: 'version',
		summary: 'Print the installed Lore CLI version.',
		usage: '[--json] | --version [--json]',
		options: options.JSON_OUTPUT,
		example: 'version --json',
		related: ['status'],
	},
	{
		name: 'telemetry',
		summary: 'Check or change product analytics for your account. These commands send no events.',
		example: 'telemetry status',
	},
	{
		name: 'telemetry status',
		summary: 'Show the saved preference and effective state in this environment.',
		usage: '',
		example: 'telemetry status',
	},
	{
		name: 'telemetry disable',
		summary: 'Save an opt-out for future sessions. Unset POSTHOG_TELEMETRY=1 to honor it.',
		usage: '',
		example: 'telemetry disable',
		related: ['telemetry status', 'telemetry enable'],
	},
	{
		name: 'telemetry enable',
		summary: 'Allow analytics with a valid project token. Environment opt-outs still apply.',
		usage: '',
		example: 'telemetry enable',
		related: ['telemetry status', 'telemetry disable'],
	},
	{
		name: 'init',
		summary:
			'Initialize the private registry and scaffold lore.config.json and docs/ in the current directory.',
		usage: '[--registry-only]',
		options: { '--registry-only': 'Create or validate only the private registry.' },
		example: 'init',
		related: ['policy check', 'project add', 'edit'],
	},
	{
		name: 'edit',
		summary: 'Edit a copy of projects.json in VISUAL or EDITOR and validate before saving.',
		usage: '',
		example: 'edit',
		related: ['init', 'project list'],
	},
	{
		name: 'discovery',
		summary: 'Show the discovery preference. The default is explicit.',
		usage: '[--json]',
		options: options.JSON_OUTPUT,
		example: 'discovery',
		related: ['discover'],
	},
	{
		name: 'discovery set',
		summary: 'Change the discovery preference for your account.',
		usage: DISCOVERY_MODES.join('|'),
		args: {
			explicit: 'Require manual registration.',
			assisted: 'Allow assisted checkout discovery.',
		},
		example: 'discovery set assisted',
		related: ['discover'],
	},
	{
		name: 'discover',
		summary: 'Preview registration or linking for a checkout. Requires assisted discovery.',
		usage: '--workspace PATH [--prompt] [--id ID]',
		options: options.DISCOVER,
		example: 'discover --workspace /example/dashboard',
		related: ['discovery set', 'link'],
	},
	{
		name: 'project',
		summary: 'Manage projects in your private registry.',
		example: 'project list',
		related: ['init', 'link', 'unlink'],
	},
	{
		name: 'project add',
		summary: 'Register a verified policy and optionally link checkouts in one update.',
		usage: `ID ${POLICY} [--repo PATH]... [--read-write]`,
		args: ID,
		options: options.PROJECT_ADD,
		example: 'project add atlas --config /example/atlas/lore.config.json --repo /example/atlas',
		related: ['link', 'status'],
	},
	{
		name: 'project list',
		summary: 'List project IDs, access modes and linked checkout counts.',
		usage: '[--json]',
		options: options.JSON_OUTPUT,
		example: 'project list --json',
	},
	{
		name: 'project show',
		summary: 'Show stored settings and local paths for one registered project.',
		usage: 'ID [--json]',
		args: ID,
		options: options.JSON_OUTPUT,
		example: 'project show atlas',
	},
	{
		name: 'project remove',
		summary: 'Remove a registration without deleting project files.',
		usage: 'ID [--unlink]',
		args: ID,
		options: { '--unlink': 'Also remove repository mappings. Required if any remain.' },
		example: 'project remove atlas',
		related: ['unlink'],
	},
	{
		name: 'link',
		summary: 'Associate one or more checkouts with a registered project.',
		usage: 'ID --repo PATH [--repo PATH]...',
		args: ID,
		options: options.REPO,
		example: 'link atlas --repo /example/dashboard',
		related: ['project add', 'unlink'],
	},
	{
		name: 'unlink',
		summary: 'Remove one checkout mapping without deleting any project files.',
		usage: '--repo PATH',
		options: { '--repo PATH': 'Absolute path of the linked checkout.' },
		example: 'unlink --repo /example/dashboard',
		related: ['link', 'project remove'],
	},
	{
		name: 'search',
		summary: 'Search Markdown paths and lines for a case-insensitive literal match.',
		usage: `QUERY ${DOCUMENT}`,
		args: { QUERY: 'Text to find. Quote phrases containing spaces.' },
		options: options.DOCUMENT,
		example: 'search "retry queue" --project atlas',
		related: ['list', 'read'],
	},
	{
		name: 'read',
		summary: 'Print a Markdown document, including its frontmatter.',
		usage: `DOCUMENT ${DOCUMENT}`,
		args: { DOCUMENT: 'Markdown path relative to the documentation root.' },
		options: options.DOCUMENT,
		example: 'read architecture/overview.md --project atlas',
		related: ['search', 'list'],
	},
	{
		name: 'list',
		summary: 'List visible Markdown documents with optional filters.',
		usage: `[--category NAME] [--status VALUE] [--limit N] ${DOCUMENT}`,
		options: options.LIST,
		example: 'list --category decisions --project atlas',
		related: ['read', 'adr list'],
	},
	{
		name: 'adr',
		summary: 'Browse architecture decisions and preview new records.',
		example: 'adr list --project atlas',
		related: ['docs check'],
	},
	{
		name: 'adr list',
		summary: 'List decisions in the configured ADR directory.',
		usage: `[--status VALUE] [--limit N] ${DOCUMENT}`,
		options: options.FILTERS,
		example: 'adr list --status accepted --project atlas',
	},
	{
		name: 'adr read',
		summary: 'Print the decision matching one ADR number.',
		usage: `NUMBER ${DOCUMENT}`,
		args: { NUMBER: 'Numeric prefix, with or without leading zeros.' },
		options: options.DOCUMENT,
		example: 'adr read 4 --project atlas',
	},
	{
		name: 'adr next',
		summary: 'Preview the next decision number and filename prefix without reserving it.',
		usage: DOCUMENT,
		options: options.DOCUMENT,
		example: 'adr next --project atlas',
		related: ['adr template'],
	},
	{
		name: 'adr template',
		summary: 'Print an ADR scaffold without creating a file.',
		usage: `TITLE [--slug SLUG] [--status VALUE] ${DOCUMENT}`,
		args: { TITLE: 'Decision title.' },
		options: options.ADR_TEMPLATE,
		example: 'adr template "Use retry queue" --project atlas',
	},
	{
		name: 'docs',
		summary: 'Check the integrity of project documentation.',
		example: 'docs check --project atlas',
		related: ['policy check'],
	},
	{
		name: 'docs check',
		summary: 'Audit Markdown links, anchors, frontmatter and ADRs without editing files.',
		usage: `${TARGET} [--errors-only] [--json]`,
		options: options.DOCS_CHECK,
		example: 'docs check --workspace /example/dashboard --errors-only',
	},
	{
		name: 'policy',
		summary: 'Prepare and check a project policy before registration.',
		example: 'policy template',
		related: ['project add'],
	},
	{
		name: 'policy template',
		summary: 'Print a starter lore.config.json without writing a file.',
		usage: '[--docs-root PATH] [--flat | --bucket-size N] [--json]',
		options: options.POLICY_TEMPLATE,
		example: 'policy template --bucket-size 25',
	},
	{
		name: 'policy check',
		summary: 'Validate a policy and inspect its documentation root offline.',
		usage: `${POLICY} [--json]`,
		options: options.POLICY_CHECK,
		example: 'policy check --config /example/atlas/lore.config.json',
	},
	{
		name: 'skill',
		summary: 'Explore portable prompts and manage local learning progress.',
		example: 'skill list',
		related: ['tui'],
	},
	{
		name: 'skill list',
		summary: 'List built-in skills and descriptions without a project.',
		usage: '[--json]',
		options: options.JSON_OUTPUT,
		example: 'skill list',
		related: ['skill show'],
	},
	{
		name: 'skill show',
		summary: 'Print a skill prompt, optionally with verified project context.',
		usage: `${SKILL} [--focus TEXT] [${SELECTOR}] [--json]`,
		options: options.SKILL_SHOW,
		example: 'skill show review --focus staged',
		related: ['skill template'],
	},
	{
		name: 'skill template',
		summary: 'Print a reusable prompt template without editing client settings.',
		usage: `${SKILL} [--format ${SKILL_TEMPLATE_FORMATS.join('|')}] [${SELECTOR}] [--json]`,
		options: options.SKILL_TEMPLATE,
		example: 'skill template review --format slash-command',
	},
	{
		name: 'skill progress',
		summary: 'Manage learning topics stored locally for one project.',
		example: 'skill progress show --project atlas',
		related: ['skill show'],
	},
	{
		name: 'skill progress show',
		summary: 'Show saved topics without creating progress storage.',
		usage: DOCUMENT,
		options: options.DOCUMENT,
		example: 'skill progress show --project atlas',
	},
	{
		name: 'skill progress record',
		summary: 'Save or update one learning topic.',
		usage: `TOPIC [--status ${PROGRESS_STATUSES.join('|')}] [--notes TEXT] (${SELECTOR})`,
		args: TOPIC,
		options: options.RECORD,
		example: 'skill progress record retries --status completed --project atlas',
	},
	{
		name: 'skill progress remove',
		summary: 'Delete a single saved learning topic.',
		usage: `TOPIC (${SELECTOR})`,
		args: TOPIC,
		options: options.PROJECT,
		example: 'skill progress remove retries --project atlas',
	},
	{
		name: 'skill progress clear',
		summary: 'Preview removal of all saved progress for one project.',
		usage: `[--apply] (${SELECTOR})`,
		options: options.CLEAR,
		example: 'skill progress clear --project atlas',
		related: ['skill progress remove'],
	},
	{
		name: 'tui',
		summary: 'Browse documentation in the optional interactive terminal app.',
		usage: `[--debug] ${TARGET}`,
		options: options.TUI,
		example: 'tui --project atlas',
		related: ['project list'],
	},
	{
		name: 'tui onboard',
		summary: 'Register or link a checkout interactively after confirmation.',
		usage: '[--workspace PATH] [--debug]',
		options: options.ONBOARD,
		example: 'tui onboard',
		related: ['discovery set'],
	},
	{
		name: 'install opencode',
		summary: 'Preview installation of the global read-only OpenCode plugin.',
		usage: '[--experimental] [--apply]',
		options: options.INSTALL,
		example: 'install opencode',
		related: ['status', 'restore'],
	},
	{
		name: 'restore opencode',
		summary: 'Preview removal of the global OpenCode plugin.',
		usage: '[--apply]',
		options: { '--apply': 'Remove only the unchanged, owned plugin and receipt.' },
		example: 'restore opencode',
		related: ['status', 'install'],
	},
	{
		name: 'status',
		summary: 'Inspect the local installation and optionally probe one project or inspect a client.',
		usage: '[options] [--json]',
		example: 'status --workspace /example/dashboard',
		related: ['doctor'],
	},
	{
		name: 'doctor',
		summary: 'Report individual PASS, WARN and FAIL results for diagnostic checks.',
		usage: '[options] [--json]',
		example: 'doctor --config /example/atlas/lore.config.json',
		related: ['status'],
	},
	{
		name: 'completion',
		summary: 'Print a static completion script without editing shell profiles.',
		usage: `(${COMPLETION_SHELLS.join(' | ')})`,
		example: 'completion zsh',
		related: ['help'],
	},
	{
		name: 'help',
		summary:
			'Show global usage or help for one command. You can also append --help to a command path.',
		usage: '[COMMAND [SUBCOMMAND ...]]',
		example: 'help project add',
		related: ['completion'],
	},
];
