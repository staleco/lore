import {
	ADR_SUBS,
	DISCOVERY_LIST,
	FORMATS_LIST,
	HELP_GROUPS,
	PLATFORMS_LIST,
	POLICY_SUBS,
	PROGRESS_SUBS,
	PROJECT_SUBS,
	SHELLS_LIST,
	SKILLS_LIST,
	SKILL_SUBS,
	STATUSES_LIST,
	TELEMETRY_SUBS,
	TOP_COMMANDS,
	TOP_OPTIONS,
} from './completionData.ts';
import { HELP_PATHS } from './help.ts';

function complete(condition: string, spec: string): string {
	return `complete -c lore -f -n '${condition}' ${spec}`;
}

// Neither help nor telemetry status takes the regular diagnostic flags.
const COMMAND =
	'not contains -- help (commandline -opc)[2]; and not contains -- telemetry (commandline -opc)[2]; and ';

function flag(condition: string, name: string, extra = ''): string {
	return complete(COMMAND + condition, `-l ${name}${extra ? ` ${extra}` : ''}`);
}

function option(condition: string, name: string): string {
	return complete(COMMAND + condition, `-a '${name}'`);
}

function helpLines(): string[] {
	const path = '(string join " " (commandline -opc))';
	const topics = HELP_PATHS.map((name) => `"lore ${name}"`).join(' ');
	return [
		...HELP_GROUPS.map(({ prefix, choices }) =>
			complete(`test ${path} = "lore ${prefix}"`, `-a '${choices}'`),
		),
		complete(`contains -- ${path} ${topics}`, "-l help -d 'Show command help'"),
	];
}

/** Render static read-only fish completions without invoking commands at completion time. */
export function renderFish(): string {
	const topLines = [
		...TOP_COMMANDS.map((cmd) => complete('__fish_use_subcommand', `-a '${cmd}'`)),
		...TOP_OPTIONS.map((opt) => complete('__fish_use_subcommand', `-l ${opt.slice(2)}`)),
	];
	const subLines = [
		complete(
			'test (string join " " (commandline -opc)) = "lore telemetry"',
			`-a '${TELEMETRY_SUBS}'`,
		),
		option('__fish_seen_subcommand_from discovery; and not __fish_seen_subcommand_from set', 'set'),
		option(
			'__fish_seen_subcommand_from discovery; and __fish_seen_subcommand_from set',
			DISCOVERY_LIST,
		),
		option(
			`__fish_seen_subcommand_from project; and not __fish_seen_subcommand_from ${PROJECT_SUBS.join(' ')}`,
			PROJECT_SUBS.join(' '),
		),
		option(
			`__fish_seen_subcommand_from adr; and not __fish_seen_subcommand_from ${ADR_SUBS.join(' ')}`,
			ADR_SUBS.join(' '),
		),
		option(
			`__fish_seen_subcommand_from policy; and not __fish_seen_subcommand_from ${POLICY_SUBS.join(' ')}`,
			POLICY_SUBS.join(' '),
		),
		option('__fish_seen_subcommand_from docs; and not __fish_seen_subcommand_from check', 'check'),
		option(
			`__fish_seen_subcommand_from skill; and not __fish_seen_subcommand_from ${SKILL_SUBS.join(' ')}`,
			SKILL_SUBS.join(' '),
		),
		option(
			'__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from show template',
			SKILLS_LIST,
		),
		option(
			`__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from progress; and not __fish_seen_subcommand_from ${PROGRESS_SUBS.join(' ')}`,
			PROGRESS_SUBS.join(' '),
		),
		option(
			'__fish_seen_subcommand_from tui; and not __fish_seen_subcommand_from onboard',
			'onboard',
		),
		option('__fish_seen_subcommand_from install restore', 'opencode'),
		option('__fish_seen_subcommand_from completion', SHELLS_LIST),

		flag('__fish_seen_subcommand_from status doctor', 'platform', `-r -a '${PLATFORMS_LIST}'`),
		flag(
			'__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from template',
			'format',
			`-r -a '${FORMATS_LIST}'`,
		),
		flag(
			'__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from record',
			'status',
			`-r -a '${STATUSES_LIST}'`,
		),
		flag('__fish_seen_subcommand_from version', 'json', "-d 'Emit unstyled JSON'"),
		flag('__fish_seen_subcommand_from init', 'registry-only', "-d 'Skip project files'"),
		flag(
			'__fish_seen_subcommand_from discovery; and not __fish_seen_subcommand_from set',
			'json',
			"-d 'Emit unstyled JSON'",
		),
		flag(
			'__fish_seen_subcommand_from project; and __fish_seen_subcommand_from list show',
			'json',
			"-d 'Emit unstyled JSON'",
		),
		flag(
			'__fish_seen_subcommand_from search read list adr docs policy status doctor',
			'json',
			"-d 'Emit unstyled JSON'",
		),
		flag(
			'__fish_seen_subcommand_from skill; and not __fish_seen_subcommand_from record remove clear',
			'json',
			"-d 'Emit unstyled JSON'",
		),

		flag(
			'__fish_seen_subcommand_from search read list adr docs skill tui status discover',
			'workspace',
			"-r -a '(__fish_complete_directories)'",
		),
		flag('__fish_seen_subcommand_from search read list adr docs skill tui status', 'project', '-r'),
		flag('__fish_seen_subcommand_from docs policy tui status doctor', 'config', '-r'),
		flag(
			'__fish_seen_subcommand_from project; and __fish_seen_subcommand_from add',
			'config',
			'-r',
		),
		flag(
			'__fish_seen_subcommand_from docs policy tui status doctor',
			'root',
			"-r -a '(__fish_complete_directories)'",
		),
		flag(
			'__fish_seen_subcommand_from project; and __fish_seen_subcommand_from add',
			'root',
			"-r -a '(__fish_complete_directories)'",
		),
		flag(
			'__fish_seen_subcommand_from link unlink',
			'repo',
			"-r -a '(__fish_complete_directories)'",
		),
		flag(
			'__fish_seen_subcommand_from project; and __fish_seen_subcommand_from add',
			'repo',
			"-r -a '(__fish_complete_directories)'",
		),
		flag('__fish_seen_subcommand_from discover', 'prompt', "-d 'Confirm before writing'"),
		flag('__fish_seen_subcommand_from discover', 'id', '-r'),
		flag('__fish_seen_subcommand_from project; and __fish_seen_subcommand_from add', 'read-write'),
		flag('__fish_seen_subcommand_from project; and __fish_seen_subcommand_from remove', 'unlink'),
		flag('__fish_seen_subcommand_from list', 'category', '-r'),
		flag('__fish_seen_subcommand_from list', 'limit', '-r'),
		flag('__fish_seen_subcommand_from adr; and __fish_seen_subcommand_from list', 'status', '-r'),
		flag('__fish_seen_subcommand_from adr; and __fish_seen_subcommand_from list', 'limit', '-r'),
		flag('__fish_seen_subcommand_from adr; and __fish_seen_subcommand_from template', 'slug', '-r'),
		flag(
			'__fish_seen_subcommand_from adr; and __fish_seen_subcommand_from template',
			'status',
			'-r',
		),
		flag('__fish_seen_subcommand_from docs; and __fish_seen_subcommand_from check', 'errors-only'),
		flag(
			'__fish_seen_subcommand_from policy; and __fish_seen_subcommand_from template',
			'docs-root',
			'-r',
		),
		flag('__fish_seen_subcommand_from policy; and __fish_seen_subcommand_from template', 'flat'),
		flag(
			'__fish_seen_subcommand_from policy; and __fish_seen_subcommand_from template',
			'bucket-size',
			'-r',
		),
		flag('__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from show', 'focus', '-r'),
		flag(
			'__fish_seen_subcommand_from skill; and __fish_seen_subcommand_from record',
			'notes',
			'-r',
		),
		flag('__fish_seen_subcommand_from tui', 'debug', "-d 'Emit sanitized stderr debug logs'"),
		flag(
			'__fish_seen_subcommand_from install',
			'experimental',
			"-d 'Opt into experimental plugin'",
		),
		flag('__fish_seen_subcommand_from install restore clear', 'apply', "-d 'Apply changes'"),
		flag('__fish_seen_subcommand_from status doctor', 'server', '-r'),
		flag('__fish_seen_subcommand_from status doctor', 'client-config', '-r'),
		flag('__fish_seen_subcommand_from status doctor', 'client-status-stdin'),
		flag('__fish_seen_subcommand_from status doctor', 'client-registration-stdin'),
	];
	return [
		'# Static read-only fish completions for Lore (generated by `lore completion fish`).',
		'# Never modifies shell profiles or invokes external commands at completion time.',
		'',
		...topLines,
		...helpLines(),
		...subLines,
		'',
	].join('\n');
}
