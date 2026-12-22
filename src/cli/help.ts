import { RUNTIME } from '../runtime.ts';
import { HELP_TOPICS, type HelpTopic } from './helpTopics.ts';
import { UsageError } from './options.ts';

const topics = new Map<string, HelpTopic>();
const checkoutOnly = new Set(['tui', 'tui onboard', 'install opencode', 'restore opencode']);
for (const topic of HELP_TOPICS) {
	// The sole supported client is also the entire install/restore help page.
	if (topic.name === 'install opencode') topics.set('install', topic);
	if (topic.name === 'restore opencode') topics.set('restore', topic);
	topics.set(topic.name, topic);
}

/** Exact paths accepted after `lore help` or before `--help`. */
export const HELP_PATHS = [...topics.keys()];

const children = new Map<string, Map<string, string>>();
for (const [path, topic] of topics) {
	if (RUNTIME.packaged && checkoutOnly.has(topic.name)) continue;
	const split = path.lastIndexOf(' ');
	const parent = path.substring(0, split);
	const group = children.get(parent) ?? new Map<string, string>();
	group.set(path.slice(split + 1), topic.summary);
	children.set(parent, group);
}

/** Return just the next word for a command group or the global command list. */
export function subcommands(path = ''): string[] {
	return [...(children.get(path)?.keys() ?? [])];
}

function usage(topic: HelpTopic): string {
	return `lore ${topic.name} ${topic.usage ?? 'SUBCOMMAND'}`.trimEnd();
}

const STATUS_SELECTORS = `  --project ID              Probe a registered project (status only)
  --workspace PATH          Resolve a linked workspace and probe it (status only)`;
const DIAGNOSTICS = `  --config PATH             Probe this explicit project policy read-only
  --root PATH               Assert the documentation root (requires --config)
  --platform opencode       Inspect OpenCode V2 global registration
  --platform claude-code    Inspect a Claude Code MCP file (requires --client-config)
  --platform antigravity    Inspect Antigravity mcp_config.json (requires --client-config)
  --platform cursor         Inspect Cursor mcp.json (requires --client-config)
  --platform vscode         Inspect a VS Code MCP file (requires --client-config)
  --client-config PATH      Inspect one JSON file (JSONC for OpenCode or VS Code editor files)
  --server NAME             Select a registration or check the supplied Codex name
  --client-status-stdin     Read one Claude Code system/init or OpenCode GET /api/mcp
                            snapshot through EOF
  --platform codex          Inspect one supplied Codex registration (requires flag below)
  --client-registration-stdin
                            Read codex mcp get NAME --json through EOF (Codex only)
  --json                    Emit one unstyled UTF-8 JSON diagnostic report on stdout`;

const commands = HELP_TOPICS.filter(
	(topic) => topic.usage !== undefined && (!RUNTIME.packaged || !checkoutOnly.has(topic.name)),
).map(usage);
const checkoutNotice = 'The TUI and OpenCode plugin management require a Lore checkout.';
const clientHelp = RUNTIME.packaged
	? checkoutNotice
	: `OpenCode installation and restoration preview by default.
Install the unverified global read-only plugin with --experimental --apply.
Restore with --apply to remove only an unchanged, owned adapter.`;
export const HELP = `Usage: ${commands.join('\n       ')}
       lore COMMAND [SUBCOMMAND ...] --help
       lore --help

Diagnostic options:
${STATUS_SELECTORS}
${DIAGNOSTICS}

Search, list or read Markdown and ADRs in one linked workspace or registered project (read-only).
DOCUMENT is relative to the documentation root. Use absolute paths except for template --docs-root.
Client options require the corresponding --platform.
Choose at most one of --workspace, --project and --config. Probes are always read-only.
Projects default to read-only. Unlink removes only the repository mapping.
Remove a project with project remove (pass --unlink to drop its repository links too).
Edit opens projects.json in VISUAL or EDITOR and validates before saving atomically.
Assisted discovery is opt-in (lore discovery set assisted); discover previews read-only unless --prompt is confirmed in a TTY.
Repeat --repo on project add or link to save all requested mappings together.
Pass --json on supported read-only commands for unstyled UTF-8 JSON stdout (empty stdout on exit 1/2).
${clientHelp}`;

/** Accept command names only, never arbitrary operands or flags around a help request. */
export function helpTopic(words: readonly string[]): HelpTopic {
	const topic = topics.get(words.join(' '));
	if (!topic || words.some((word) => word.includes(' '))) {
		throw new UsageError('Unknown help topic. Use lore help COMMAND with only subcommand names.');
	}
	return topic;
}

function table(label: string, entries: Readonly<Record<string, string>>): string {
	const width = Math.max(...Object.keys(entries).map((key) => key.length));
	const rows = Object.entries(entries).map(([key, text]) => `  ${key.padEnd(width)}  ${text}`);
	return `${label}:\n${rows.join('\n')}`;
}

function options(topic: HelpTopic): string {
	const help = 'Show this help.';
	if (topic.name !== 'status' && topic.name !== 'doctor') {
		return table('Options', { ...topic.options, '--help': help });
	}
	const selectors = topic.name === 'status' ? `${STATUS_SELECTORS}\n` : '';
	const selection =
		topic.name === 'status' ? 'Choose at most one of --workspace, --project and --config. ' : '';
	return `Options:\n${selectors}${DIAGNOSTICS}
  --help                    ${help}

${selection}Probes are read-only. Client options require --platform. Use absolute paths.`;
}

/** Render a topic without resolving a project or starting the underlying command. */
export function renderHelp(topic?: HelpTopic): string {
	if (!topic) return HELP;
	if (RUNTIME.packaged && checkoutOnly.has(topic.name)) return checkoutNotice;
	const group = children.get(topic.name);
	const forms = [usage(topic)];
	if (group && topic.usage !== undefined) forms.push(`lore ${topic.name} SUBCOMMAND`);
	const sections = [`lore ${topic.name}`, topic.summary, `Usage:\n  ${forms.join('\n  ')}`];
	if (group) sections.push(table('Subcommands', Object.fromEntries(group)));
	if (topic.args) sections.push(table('Arguments', topic.args));
	sections.push(options(topic), `Example:\n  lore ${topic.example}`);
	const parent = topic.name.split(' ').slice(0, -1).join(' ');
	const related = [
		...(parent && topics.get(parent) !== topic ? [parent] : []),
		...(topic.related ?? []),
	];
	if (related.length) sections.push(`See also:\n  lore help ${related.join('\n  lore help ')}`);
	return sections.join('\n\n');
}
