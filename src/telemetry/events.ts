import type { Command } from '../cli/arguments.ts';
import type { ClientTarget } from '../diagnostics/types.ts';
import type { ToolName } from '../mcp/toolSchemas.ts';
import type { SkillName } from '../skills/catalog.ts';

type Action = Extract<Command, { command: { action: string } }>['command']['action'];
type Client = ClientTarget['platform'] | 'lore-tui' | 'other';
type Measurement = { outcome: 'success' | 'failure'; duration_ms: number };

/** Only parsed operation labels and measurements cross the collection boundary. */
export type ProductEvent =
	| ({
			event: 'lore_command_executed';
			interface: 'cli';
			command: Command['name'];
			action?: Action;
	  } & Measurement)
	| { event: 'lore_project_registered' | 'lore_repository_linked'; interface: 'cli' }
	| { event: 'lore_mcp_session_started'; interface: 'mcp'; client: Client }
	| ({ event: 'lore_mcp_tool_called'; interface: 'mcp'; tool: ToolName } & Measurement)
	| { event: 'lore_tui_launched'; interface: 'tui'; mode: 'browse' | 'onboard' }
	| { event: 'lore_skill_used'; interface: 'cli' | 'mcp'; skill: SkillName }
	| {
			event: 'lore_operation_failed';
			interface: 'cli' | 'mcp';
			category: 'usage' | 'command' | 'tool' | 'prompt' | 'internal';
	  };

export type Capture = (event: ProductEvent) => void;

/** A collector failure must never turn a completed command or write into a reported failure. */
export function record(capture: Capture | undefined, event: ProductEvent) {
	try {
		capture?.(event);
	} catch {
		// Drop the event without exposing its contents on either output stream.
	}
}

export function measurement(start: number, failed: boolean): Measurement {
	return {
		outcome: failed ? 'failure' : 'success',
		duration_ms: Math.round(performance.now() - start),
	};
}

/** clientInfo is self-reported and may contain arbitrary private text. */
export function clientLabel(name: unknown): Client {
	if (typeof name !== 'string' || name.length > 64) return 'other';
	const label = name.toLowerCase();
	switch (label) {
		case 'opencode':
		case 'codex':
		case 'claude-code':
		case 'antigravity':
		case 'cursor':
		case 'vscode':
		case 'lore-tui':
			return label;
		case 'codex-mcp-client':
			return 'codex';
		case 'claude code':
			return 'claude-code';
		case 'visual studio code':
			return 'vscode';
		default:
			return 'other';
	}
}

export function recordRegistration(
	capture: Capture | undefined,
	changes: { registered: boolean; linked: boolean },
) {
	if (changes.registered) record(capture, { event: 'lore_project_registered', interface: 'cli' });
	if (changes.linked) record(capture, { event: 'lore_repository_linked', interface: 'cli' });
}
